import type { ComponentViewModel } from './types';

export interface PropSpec {
  name: string;
  key: string;
  readonly?: boolean;
  copy?: boolean;
  /** Read from the target. Default: `target[key]`. */
  get?: (target: any) => any;
  /** Write to the target. Default: `target[key] = value`. */
  set?: (target: any, value: any) => void;
}

/**
 * Build a view model whose properties read/write `getTarget()` live.
 * Data-driven so supporting another component = adding a row to a schema.
 */
export function createModel(specs: PropSpec[], getTarget: () => any): ComponentViewModel {
  const model: ComponentViewModel = { props: specs.map(({ name, key, readonly, copy }) => ({ name, key, readonly, copy })) };
  for (const s of specs) {
    Object.defineProperty(model, s.key, {
      enumerable: true,
      get: () => {
        const t = getTarget();
        if (!t) return undefined;
        try {
          return s.get ? s.get(t) : t[s.key];
        } catch {
          return '(error reading value)';
        }
      },
      set: (v: any) => {
        const t = getTarget();
        if (!t) return;
        try {
          if (s.set) s.set(t, v);
          else t[s.key] = v;
        } catch (e) {
          console.warn(`[cccdev] cannot set ${s.key}`, e);
        }
      },
    });
  }
  return model;
}

/** Component class name -> editable property rows. */
export type Schemas = Record<string, PropSpec[]>;

export function modelFromSchemas(
  schemas: Schemas,
  name: string,
  getTarget: () => any,
): ComponentViewModel | null {
  const specs = schemas[name];
  return specs && specs.length > 0 ? createModel(specs, getTarget) : null;
}
