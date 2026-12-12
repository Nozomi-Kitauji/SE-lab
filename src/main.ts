import { createInterface } from 'node:readline';
import { createApp } from './host/createApp.ts';
import { PluginLoader } from './host/PluginLoader.ts';

const { cli, registry } = createApp();
const loader = new PluginLoader(registry, console.log);
const args = process.argv.slice(2);

if (args.length === 1 && args[0] === '--plugins') {
  await loader.fromCode(import.meta.filename, [
    { module: './plugins/plugin-stats', load: () => import('./plugins/plugin-stats/index.ts') },
    { module: './plugins/plugin-dir', load: () => import('./plugins/plugin-dir/index.ts') },
    { module: './plugins/plugin-box', load: () => import('./plugins/plugin-box/index.ts') },
  ]);
} else if (args.length === 2 && args[0] === '--config') {
  await loader.fromConfig(args[1]);
} else if (args.includes('--config')) {
  console.log('error: invalid plugin config');
}

const input=createInterface({input:process.stdin,output:process.stdout,terminal:!!process.stdin.isTTY});
console.log("svg-editor 0.1 — type 'help' for commands");
if (process.stdin.isTTY) input.setPrompt('svg> ');
if (process.stdin.isTTY) input.prompt();
input.on('line',line=>{ const output=cli.execute(line); if (output) console.log(output); if (process.stdin.isTTY) input.prompt(); });
