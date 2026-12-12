import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test, { type TestContext } from 'node:test';
import { PluginLoader } from './PluginLoader.ts';
import { createApp } from './createApp.ts';
import ProbePlugin, { PingCommand } from '../../test/fixtures/probe-plugin/index.ts';
import type { PluginContext } from '../public.ts';

const banner = "svg-editor 0.1 — type 'help' for commands";
const entry = resolve(import.meta.dirname, '../main.ts');

function fixture(t: TestContext) {
  const base = mkdtempSync(join(tmpdir(), 'svg host #'));
  t.after(() => rmSync(base, { force: true, recursive: true }));
  const config = join(base, 'setup', 'plugins.json');
  mkdirSync(dirname(config));
  function plugin(name: string, command: string, code: string, extra = {}) {
    const dir = join(dirname(config), name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({
      name, type: 'module', main: './entry.js', contributes: { commands: [command] }, ...extra,
    }));
    writeFileSync(join(dir, 'entry.js'), code);
  }
  function run(value: unknown, input: string, args = ['--config', config]) {
    writeFileSync(config, typeof value === 'string' ? value : JSON.stringify(value));
    const cli = spawnSync(process.execPath, [entry, ...args], { cwd: base, input, encoding: 'utf8', timeout: 15000 });
    assert.ifError(cli.error);
    assert.equal(cli.status, 0, cli.stderr);
    assert.equal(cli.stderr, '');
    return cli.stdout.trimEnd().split('\n');
  }
  return { config, plugin, run };
}

// 在临时目录生成普通 ESM 包，通过真实 Node 模块解析和真实注册表执行。
function command(name: string, after = '') {
  return `export default class {
    activate(ctx, options) {
      ctx.registerCommand(new class {
        name = '${name}'; syntax = '${name}'; requiresDocument = false;
        execute() { return options?.text ?? this.name; }
      });
      ${after}
    }
  }`;
}

test('相对配置目录加载目录、文件与包名，保持选项及顺序，跳过禁用项', t => {
  const { plugin, run } = fixture(t);
  plugin('alpha', 'a', command('a'));
  plugin('node_modules/@demo/second', 'b', command('b'), { exports: './entry.js' });
  plugin('third', 'c', command('c'));
  plugin('skip', 'off', 'throw Error("不应执行")');
  const output = run({ plugins: [
    { module: './alpha', options: { text: '自定义' } },
    { module: './skip', enabled: false },
    { module: '@demo/second', enabled: true },
    { module: './third/entry.js' },
  ] }, 'a\nb\nc\noff\nhelp\n');
  assert.deepEqual(output.slice(0, 5), [banner, '自定义', 'b', 'c', 'error: unknown command: off']);
  assert.deepEqual(output.slice(-3).map(line => line.trim()), ['a', 'b', 'c']);
});

test('不存在、无默认导出、求值和依赖失败各自诊断，后续插件正常加载', t => {
  const { plugin, run } = fixture(t);
  plugin('named', 'n', 'export class Named {}');
  plugin('evaluate', 'e', 'throw Error("first\\nsecond")');
  plugin('dependency', 'd', 'import "./absent.js"');
  plugin('later', 'ok', command('ok'));
  const output = run({ plugins: ['./missing', 'no-such-svg-pkg', './named', './evaluate', './dependency', './later']
    .map(module => ({ module })) }, 'ok\ninit\n');
  assert.deepEqual(output.slice(0, 3), [
    'error: plugin not found: ./missing', 'error: plugin not found: no-such-svg-pkg',
    'error: plugin has no default export: ./named',
  ]);
  assert.match(output[3], /^error: plugin failed to activate: evaluate \(first second\)$/);
  assert.match(output[4], /^error: plugin failed to activate: dependency \(.*absent.js/);
  assert.deepEqual(output.slice(5), [banner, 'ok', 'canvas 800x600 created']);
});

test('清单、激活和重复注册都撤销本包，保留先前插件并让后续包重用暂存名', t => {
  const { plugin, run } = fixture(t);
  plugin('before', 'stable', command('stable'));
  plugin('mismatch', 'false-name', command('temp'));
  plugin('throws', 'temp', command('temp', 'throw Error("boom")'));
  plugin('duplicate', 'temp', command('temp', 'ctx.registerCommand(new class { name="stable"; execute() {} })'));
  plugin('after', 'temp', command('temp'));
  const output = run({ plugins: ['before', 'mismatch', 'throws', 'duplicate', 'after']
    .map(name => ({ module: './' + name })) }, 'stable\ntemp\n');
  assert.match(output[0], /^error: plugin manifest mismatch: mismatch \(declared: .*false-name.*registered: .*temp/);
  assert.deepEqual(output.slice(1), [
    'error: plugin failed to activate: throws (boom)', 'error: duplicate registration: commands/stable',
    banner, 'stable', 'temp',
  ]);
});

test('非法配置整份拒绝，仍能运行内置命令', t => {
  const { plugin, run } = fixture(t);
  plugin('one', 'one', command('one'));
  const expected = ['error: invalid plugin config', banner, 'error: unknown command: one', 'canvas 800x600 created'];
  for (const value of ['{', null, {}, { plugins: 'no' }, ...[null, { module: ' ' },
    { module: './one', enabled: 'no' }, { module: './one', options: [] }].map(item =>
      ({ plugins: [{ module: './one' }, item] }))]) {
    assert.deepEqual(run(value, 'one\ninit\n'), expected);
  }
  for (const args of [['--config'], ['--config', 'missing.json'], ['--plugins', '--config', 'setup/plugins.json']]) {
    assert.deepEqual(run({ plugins: [] }, 'one\ninit\n', args), expected);
  }
});

test('代码装配同样检查清单、异常与重复，不泄露暂存项，选项传给独立实例', async () => {
  const app = createApp();
  const diagnostics: string[] = [];
  const loader = new PluginLoader(app.registry, message => diagnostics.push(message));
  const module = '../../test/fixtures/probe-plugin';
  const received: unknown[] = [];
  class Partial {
    activate(ctx: PluginContext, options?: unknown) {
      received.push(options);
      ctx.registerCommand(new PingCommand());
    }
  }
  class Failing extends Partial {
    override activate(ctx: PluginContext) {
      super.activate(ctx);
      throw new Error('rollback');
    }
  }

  const good = { module, load: async () => ({ default: ProbePlugin }) };
  await loader.fromCode(import.meta.filename, [
    { module, load: async () => ({ default: Partial }), options: { level: 2 } },
    { module, load: async () => ({ default: Failing }) },
    good, good,
  ]);
  assert.deepEqual(received, [{ level: 2 }, undefined]);
  assert.equal(diagnostics.length, 3);
  assert.match(diagnostics[0], /^error: plugin manifest mismatch: @svgframe\/test-contract-probe/);
  assert.equal(diagnostics[1], 'error: plugin failed to activate: @svgframe/test-contract-probe (rollback)');
  assert.equal(diagnostics[2], 'error: duplicate registration: shapes/probe-panel');
  assert.equal(app.cli.execute('probe-ping'), 'pong');
});

test('按包名可只声明 ESM import 入口，错误的构造器不影响后续包', t => {
  const { plugin, run } = fixture(t);
  plugin('broken', 'bad', 'export default class { constructor() { throw Error("constructor") } }');
  plugin('node_modules/esm-only', 'ok', command('ok'), { exports: { import: './entry.js' } });
  assert.deepEqual(run({ plugins: [{ module: './broken' }, { module: 'esm-only' }] }, 'ok\n'), [
    'error: plugin failed to activate: broken (constructor)', banner, 'ok',
  ]);
});

test('本地插件缺少自己的清单时拒绝加载，不借用上级清单或执行入口', t => {
  const { config, plugin, run } = fixture(t);
  const root = dirname(config);
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'svg-editor-lab', type: 'module' }));
  mkdirSync(join(root, 'orphan'));
  writeFileSync(join(root, 'orphan/index.js'), 'throw Error("不应执行入口")');
  mkdirSync(join(root, 'empty'));
  plugin('later', 'ok', command('ok'));
  const missing = ['./orphan', './orphan/index.js', './empty'];
  const output = run({ plugins: [...missing, './later'].map(module => ({ module })) }, 'ok\ninit\n');
  assert.deepEqual(output, [
    ...missing.map(module => `error: plugin failed to activate: ${module} (missing package.json)`),
    banner, 'ok', 'canvas 800x600 created',
  ]);
});

test('本地目录和已安装包均读取包根清单，不将 dist 内的模块格式声明当插件清单', t => {
  const { config, run } = fixture(t);
  for (const [path, name] of [['local', 'local'], ['node_modules/@demo/pkg', 'installed']]) {
    const dir = join(dirname(config), path);
    mkdirSync(join(dir, 'dist'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({
      name, main: './dist/index.js', exports: { import: './dist/index.js' }, contributes: { commands: [name] },
    }));
    writeFileSync(join(dir, 'dist/package.json'), '{"type":"module"}');
    writeFileSync(join(dir, 'dist/index.js'), command(name));
  }
  const output = run({ plugins: [{ module: './local' }, { module: '@demo/pkg' }] }, 'local\ninstalled\n');
  assert.deepEqual(output, [banner, 'local', 'installed']);
});
