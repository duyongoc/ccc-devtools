import type { PropSpec, Schemas } from '../model';

/** cc.Node (3.x): position/scale are Vec3 accessors. */
export const NODE_SPECS: PropSpec[] = [
  { name: 'Name', key: 'name' },
  { name: 'X', key: 'x', get: (n) => n.getPosition().x, set: (n, v) => { const p = n.getPosition(); n.setPosition(v, p.y, p.z); } },
  { name: 'Y', key: 'y', get: (n) => n.getPosition().y, set: (n, v) => { const p = n.getPosition(); n.setPosition(p.x, v, p.z); } },
  { name: 'Z', key: 'z', get: (n) => n.getPosition().z, set: (n, v) => { const p = n.getPosition(); n.setPosition(p.x, p.y, v); } },
  { name: 'Scale X', key: 'scaleX', get: (n) => n.getScale().x, set: (n, v) => { const s = n.getScale(); n.setScale(v, s.y, s.z); } },
  { name: 'Scale Y', key: 'scaleY', get: (n) => n.getScale().y, set: (n, v) => { const s = n.getScale(); n.setScale(s.x, v, s.z); } },
  { name: 'Scale Z', key: 'scaleZ', get: (n) => n.getScale().z, set: (n, v) => { const s = n.getScale(); n.setScale(s.x, s.y, v); } },
];

/** Editable properties per component class (3.x). Add rows to expose more. */
export const COMPONENT_SCHEMAS: Schemas = {
  'cc.UITransform': [
    { name: 'Width', key: 'width', get: (c) => c.contentSize.width, set: (c, v) => c.setContentSize(v, c.contentSize.height) },
    { name: 'Height', key: 'height', get: (c) => c.contentSize.height, set: (c, v) => c.setContentSize(c.contentSize.width, v) },
    { name: 'Anchor X', key: 'anchorX', get: (c) => c.anchorPoint.x, set: (c, v) => c.setAnchorPoint(v, c.anchorPoint.y) },
    { name: 'Anchor Y', key: 'anchorY', get: (c) => c.anchorPoint.y, set: (c, v) => c.setAnchorPoint(c.anchorPoint.x, v) },
  ],
  'cc.Label': [
    { name: 'String', key: 'string' },
    { name: 'Color', key: 'color' },
    { name: 'Font Size', key: 'fontSize' },
    { name: 'Line Height', key: 'lineHeight' },
  ],
  'cc.Sprite': [{ name: 'Color', key: 'color' }],
};
