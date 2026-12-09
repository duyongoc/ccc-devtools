import { cc } from '../cc';
import type { PropSpec } from '../model';

/**
 * Generic fallback for components with no curated schema (custom scripts, cc.Widget...).
 * 2.x keeps every declared property in `Ctor.__props__`; `cc.Class.attr(Ctor, key).visible === false`
 * marks the ones the editor inspector hides (underscore fields, internals).
 */
const cache = new WeakMap<object, PropSpec[]>();

const prettify = (key: string): string => {
  const s = key.replace(/^_+/, '').replace(/^N\$/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export function reflectSpecs(component: any): PropSpec[] {
  const ctor = component?.constructor;
  if (!ctor) return [];
  const hit = cache.get(ctor);
  if (hit) return hit;
  const keys: string[] = Array.isArray(ctor.__props__) ? ctor.__props__ : [];
  const specs: PropSpec[] = [];
  for (const key of keys) {
    let attr: any = {};
    try {
      attr = cc()?.Class?.attr?.(ctor, key) ?? {};
    } catch {
      /* attr lookup failed: treat as visible */
    }
    if (attr.visible === false) continue;
    specs.push({ name: prettify(key), key, readonly: !!attr.readonly });
  }
  cache.set(ctor, specs);
  return specs;
}
