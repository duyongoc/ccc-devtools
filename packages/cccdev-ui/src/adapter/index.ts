import { cc } from './cc';
import { adapter2x } from './2x';
import { adapter3x } from './3x';
import type { AdapterCapabilities, AssetEntry, ComponentViewModel, EngineAdapter } from './types';

export type { AssetEntry, ComponentViewModel, EngineAdapter, PropDef } from './types';
export { cc, outputToConsole } from './cc';
export { isColor, colorToHex, hexToColor } from './color';

let current: EngineAdapter | null = null;

/** Pick the adapter from the running engine. Returns null until `cc` has loaded. */
function resolve(): EngineAdapter | null {
  if (current) return current;
  const c = cc();
  if (!c?.director) return null;
  const major = parseInt(String(c.ENGINE_VERSION ?? '').split('.')[0], 10);
  // Fallback when ENGINE_VERSION is missing: only 3.x has cc.UITransform.
  const is3 = major === 3 || (major !== 2 && !!c.UITransform);
  current = is3 ? adapter3x : adapter2x;
  return current;
}

/** The active adapter (call only after `isReady()` is true). */
export const engine = (): EngineAdapter => {
  const a = resolve();
  if (!a) throw new Error('[cccdev] Cocos engine is not loaded yet');
  return a;
};

const NONE: AdapterCapabilities = { persistentHighlight: false };
export const capabilities = (): AdapterCapabilities => resolve()?.capabilities ?? NONE;

export const isReady = (): boolean => resolve()?.isReady() ?? false;
export const isValid = (node: any): boolean => engine().isValid(node);
export const getScene = (): any => engine().getScene();
export const getChildren = (node: any): any[] => engine().getChildren(node);
export const getNodeId = (node: any): string => engine().getNodeId(node);
export const isInternalNode = (node: any): boolean => engine().isInternalNode(node);
export const resolveNodeByPath = (path: string[]): any => engine().resolveNodeByPath(path);
export const getComponents = (node: any) => engine().getComponents(node);
export const createNodeModel = (getNode: () => any): ComponentViewModel =>
  engine().createNodeModel(getNode);
export const getComponentViewModel = (name: string, getComponent: () => any) =>
  engine().getComponentViewModel(name, getComponent);
export const setHighlightTarget = (node: any): void => resolve()?.setHighlightTarget(node);
export const flashNode = (node: any): void => engine().flashNode(node);
export const layoutChanged = (): void => resolve()?.layoutChanged?.();
export const listAssets = (): AssetEntry[] => resolve()?.listAssets?.() ?? [];
export const supportsAssets = (): boolean => !!resolve()?.listAssets;

/** Start the per-frame highlight hook as soon as the engine is up (safe before `cc` exists). */
export const initHighlight = (): void => {
  const id = setInterval(() => {
    const a = resolve();
    if (!a) return;
    clearInterval(id);
    a.initHighlight();
  }, 500);
};
