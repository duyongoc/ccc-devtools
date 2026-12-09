import { cc } from '../cc';
import { createModel, modelFromSchemas } from '../model';
import type { EngineAdapter } from '../types';
import { flashNode } from './highlight';
import { COMPONENT_SCHEMAS, NODE_SPECS } from './schemas';

/** Cocos Creator 3.x (cc.Node is 3D: Vec3 position/scale, `uuid`, `components`, UITransform for 2D size). */
export const adapter3x: EngineAdapter = {
  id: '3x',
  capabilities: { persistentHighlight: false },

  isReady: () => !!cc() && !!cc().director?.getScene(),
  isValid: (node) => !!node && !!cc()?.isValid(node),
  getScene: () => cc()?.director?.getScene(),
  getChildren: (node) => node?.children ?? [],
  getNodeId: (node) => node.uuid,
  isInternalNode: (node) => node.name === '__DevTools_Highlight__',
  resolveNodeByPath(path) {
    let node: any = this.getScene();
    for (const uuid of path) {
      node = node?.getChildByUuid(uuid) ?? null;
      if (!node) return null;
    }
    return node;
  },
  getComponents: (node) =>
    (node?.components ?? []).map((c: any) => ({ name: c.__classname__ as string, target: c })),

  createNodeModel: (getNode) => createModel(NODE_SPECS, getNode),
  getComponentViewModel: (name, getComponent) =>
    modelFromSchemas(COMPONENT_SCHEMAS, name, getComponent),

  initHighlight() {},
  setHighlightTarget() {},
  flashNode,
};
