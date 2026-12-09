/**
 * Contract between the devtools UI (core) and a Cocos Creator engine version.
 *
 * The UI never touches `cc.*` directly. Everything version-specific (node ids, component lists,
 * property accessors, highlight drawing...) goes through an EngineAdapter. To support a new engine
 * version, add `adapter/<version>/index.ts` implementing this interface and register it in
 * `adapter/index.ts`.
 */

export interface PropDef {
  name: string;
  key: string;
  /** Display only (info row), no editor. */
  readonly?: boolean;
  /** Show a copy-to-clipboard button (readonly rows). */
  copy?: boolean;
}

/** A bag of get/set properties the property panel can render. `props` lists the editable rows. */
export interface ComponentViewModel {
  props: PropDef[];
  [key: string]: any;
}

export interface AdapterCapabilities {
  /** Selection outline stays on the game view every frame (vs. one-shot `flashNode`). */
  persistentHighlight: boolean;
}

/** One cached engine asset (Assets tab). */
export interface AssetEntry {
  uuid: string;
  name: string;
  /** Class name, e.g. 'cc.Texture2D'. */
  type: string;
  /** Project / bundle path when known. */
  path: string;
  /** Pixel size for textures, else ''. */
  dims: string;
  /** Estimated GPU/RAM bytes (textures: w*h*4), 0 if unknown. */
  bytes: number;
  refCount: number;
  /** URL the page can load as a thumbnail (standalone textures only). */
  thumbUrl: string;
}

export interface EngineAdapter {
  readonly id: '2x' | '3x';
  readonly capabilities: AdapterCapabilities;

  /** Engine booted and a scene is running. */
  isReady(): boolean;
  isValid(node: any): boolean;
  getScene(): any;
  getChildren(node: any): any[];
  /** Stable per-node id used for tree keys and selection (3.x `uuid`, 2.x `_id`). */
  getNodeId(node: any): string;
  /** Nodes created by the devtools itself, hidden from the tree. */
  isInternalNode(node: any): boolean;
  /** Walk from the scene root following child ids. */
  resolveNodeByPath(path: string[]): any;
  getComponents(node: any): Array<{ name: string; target: any }>;

  /** Property rows + accessors for the base cc.Node. */
  createNodeModel(getNode: () => any): ComponentViewModel;
  /** Property rows + accessors for a component class, or null if it has no editable schema. */
  getComponentViewModel(name: string, getComponent: () => any): ComponentViewModel | null;

  /** Call once at startup; hooks whatever per-frame drawing the adapter needs. */
  initHighlight(): void;
  /** Persistent outline target (null clears). No-op when `persistentHighlight` is false. */
  setHighlightTarget(node: any): void;
  /** One-shot highlight (a few seconds). Used when `persistentHighlight` is false. */
  flashNode(node: any): void;

  /** The devtools moved/resized the game canvas: refresh the engine's cached canvas rect (touch coords). */
  layoutChanged?(): void;
  /** Everything in the engine's asset cache (for the Assets tab). Omit if unsupported. */
  listAssets?(): AssetEntry[];
}
