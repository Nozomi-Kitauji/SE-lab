import { readFileSync, statSync } from 'node:fs';
import { createRequire, findPackageJSON } from 'node:module';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { moduleResolve } from 'import-meta-resolve';
import type { PluginManifest } from '../public.ts';

export class PluginModule {
  readonly url: URL;
  readonly manifest: PluginManifest;

  private constructor(url: URL, manifest: string) {
    this.url = url;
    this.manifest = JSON.parse(readFileSync(manifest, 'utf8'));
  }

  private static requireManifest(file: string | undefined): string {
    if (!file || !statSync(file, { throwIfNoEntry: false })?.isFile()) throw new Error('missing package.json');
    return file;
  }

  static resolve(base: string, specifier: string): PluginModule | undefined {
    try {
      if (isAbsolute(specifier) || specifier.startsWith('.')) {
        const path = resolve(dirname(base), specifier);
        const local = createRequire(base);
        // 目录先确定包边界，再解析 main。不能借用父目录或 dist 内的清单。
        if (statSync(path, { throwIfNoEntry: false })?.isDirectory()) {
          const manifest = this.requireManifest(join(path, 'package.json'));
          return new PluginModule(pathToFileURL(local.resolve(path + sep)), manifest);
        }
        const entry = local.resolve(specifier);
        return new PluginModule(pathToFileURL(entry), this.requireManifest(join(dirname(entry), 'package.json')));
      }

      // 入口按 ESM import 条件解析，清单按原包名定位，允许 exports 隐藏 package.json。
      const parent = pathToFileURL(base);
      const url = moduleResolve(specifier, parent);
      if (url.protocol !== 'file:') throw new Error('expected a plugin package');
      return new PluginModule(url, this.requireManifest(findPackageJSON(specifier, parent)));
    } catch (error) {
      // 只在顶层解析时判定“未找到”。import 中缺少依赖属于该插件加载失败。
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'MODULE_NOT_FOUND' || code === 'ERR_MODULE_NOT_FOUND') return;
      throw error;
    }
  }
}
