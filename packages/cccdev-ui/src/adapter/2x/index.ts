import { cc } from '../cc';
import { createModel, modelFromSchemas } from '../model';
import type { EngineAdapter } from '../types';
import { HL_NAME, initHighlight, setHighlightTarget } from './highlight';
import { listCachedAssets } from './assets';
import { reflectSpecs } from './reflect';
import { COMPONENT_SCHEMAS, NODE_SPECS } from './schemas';

/** Cocos Creator 2.4.x (cc.Node is 2D, id is `_id`, components live in `_components`). */
export const adapter2x: EngineAdapter = {
  id: '2x',
  capabilities: { persistentHighlight: true },

  isReady: () => !!cc()?.director?.getScene?.(),
  isValid: (node) => !!node && !!cc()?.isValid(node),
  getScene: () => cc()?.director?.getScene?.(),
  getChildren: (node) => node?.children ?? [],
  getNodeId: (node) => node._id,
  isInternalNode: (node) => node.name === HL_NAME,
  resolveNodeByPath(path) {
    let node: any = this.getScene();
    for (const id of path) {
      node = (node?.children ?? []).find((c: any) => c._id === id) ?? null;
      if (!node) return null;
    }
    return node;
  },
  getComponents: (node) =>
    (node?._components ?? []).map((c: any) => ({ name: c.__classname__ as string, target: c })),

  createNodeModel: (getNode) => createModel(NODE_SPECS, getNode),
  getComponentViewModel(name, getComponent) {
    const curated = modelFromSchemas(COMPONENT_SCHEMAS, name, getComponent);
    if (curated) return curated;
    // No curated schema (custom scripts etc.): reflect the declared properties.
    const c = getComponent();
    const specs = c ? reflectSpecs(c) : [];
    return specs.length ? createModel(specs, getComponent) : null;
  },

  initHighlight,
  setHighlightTarget,
  flashNode() {},
  layoutChanged() {
    // The preview page moved the canvas: the engine caches its rect for touch coordinates (issue #18).
    const c = cc();
    if (!c?.game?.canvas) return; // engine not booted yet
    try {
      c.internal?.inputManager?._updateCanvasBoundingRect?.();
    } catch {
      /* private engine API: never let it break the UI */
    }
  },
  listAssets: listCachedAssets,
};
