import { readFileSync } from 'node:fs';

export interface PluginEntry {
  module: string;
  enabled?: boolean;
  options?: Record<string, unknown>;
}

export class PluginConfig {
  /** 先校验整份配置，避免末尾坏条目造成前半份配置已经生效。 */
  static read(file: string): PluginEntry[] | undefined {
    try {
      const data: unknown = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      if (!this.object(data) || !Array.isArray(data.plugins)) return;
      if (!data.plugins.every(p => this.object(p)
        && typeof p.module === 'string' && p.module.trim() && !/[\r\n\0]/.test(p.module)
        && (p.enabled === undefined || typeof p.enabled === 'boolean')
        && (p.options === undefined || this.object(p.options)))) return;
      return data.plugins.filter(p => p.enabled !== false);
    } catch {
      return;
    }
  }

  private static object(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}
