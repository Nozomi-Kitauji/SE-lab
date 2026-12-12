import { resolve } from 'node:path';
import type { Registry } from '../extensions/Registry.ts';
import type { Plugin } from '../public.ts';
import { PluginConfig, type PluginEntry } from './PluginConfig.ts';
import { PluginModule } from './PluginModule.ts';

type CodeEntry = PluginEntry & { load: () => Promise<{ default: new () => Plugin }> };

export class PluginLoader {
  private readonly registry: Registry;
  private readonly report: (message: string) => void;

  constructor(registry: Registry, report: (message: string) => void) {
    this.registry = registry;
    this.report = report;
  }

  async fromCode(base: string, entries: readonly CodeEntry[]): Promise<void> {
    for (const entry of entries) {
      if (entry.enabled !== false) await this.load(base, entry, entry.load);
    }
  }

  async fromConfig(file: string): Promise<void> {
    const base = resolve(file);
    const entries = PluginConfig.read(base);
    if (!entries) return this.report('error: invalid plugin config');
    for (const entry of entries) await this.load(base, entry);
  }

  private async load(base: string, entry: PluginEntry, loadCode?: CodeEntry['load']): Promise<void> {
    let name = entry.module;
    try {
      const source = PluginModule.resolve(base, entry.module);
      if (!source) return this.report(`error: plugin not found: ${entry.module}`);
      const { manifest } = source;
      if (typeof manifest?.name === 'string') name = manifest.name;
      const exports = await (loadCode ? loadCode() : import(source.url.href));
      if (!Object.hasOwn(exports, 'default')) {
        return this.report(`error: plugin has no default export: ${entry.module}`);
      }
      // 每个宿主创建独立实例。两种装配都由内核一次性校验并提交本插件的所有扩展点。
      const result = this.registry.load(new exports.default(), manifest, entry.options);
      if (!result.ok) this.report(result.error!);
    } catch (error) {
      const reason = (error instanceof Error ? error.message : String(error)).replace(/[\r\n]+/g, ' ');
      this.report(`error: plugin failed to activate: ${name} (${reason})`);
    }
  }
}
