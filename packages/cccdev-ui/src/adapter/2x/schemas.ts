import type { PropSpec, Schemas } from '../model';
import { bridgeHint, describeScale, getSpriteInfo, spriteSizeModeName, spriteTypeName } from './assets';

/** cc.Node (2.4.x is 2D: x/y/width/height/angle/scaleX/scaleY/opacity/color/group). */
export const NODE_SPECS: PropSpec[] = [
  { name: 'Name', key: 'name' },
  { name: 'X', key: 'x' },
  { name: 'Y', key: 'y' },
  { name: 'Width', key: 'width' },
  { name: 'Height', key: 'height' },
  { name: 'Angle', key: 'angle' },
  { name: 'Scale X', key: 'scaleX' },
  { name: 'Scale Y', key: 'scaleY' },
  { name: 'Opacity', key: 'opacity' },
  { name: 'Color', key: 'color' },
  { name: 'Group', key: 'group' },
];

/** Editable properties per component class (2.4.x). Add rows to expose more. */
export const COMPONENT_SCHEMAS: Schemas = {
  // Info rows (readonly) — which image is this node showing?
  'cc.Sprite': [
    { name: 'Frame', key: 'frameName', readonly: true, copy: true, get: (c) => getSpriteInfo(c)?.frameName ?? '(no spriteFrame)' },
    {
      name: 'Path',
      key: 'assetPath',
      readonly: true,
      copy: true,
      get: (c) => {
        const i = getSpriteInfo(c);
        if (!i) return '';
        if (i.projectPath) return i.projectPath;
        if (i.bundlePath) return i.bundlePath + i.textureExt;
        return `(path unknown) ${bridgeHint()}`;
      },
    },
    {
      name: 'Source',
      key: 'source',
      readonly: true,
      get: (c) => {
        const i = getSpriteInfo(c);
        if (!i) return '';
        const parts = [`${i.textureSize} ${i.textureExt}`.trim(), `frame ${i.frameSize}`];
        if (i.trimmed) parts.push('trimmed');
        if (i.rotated) parts.push('rotated');
        if (i.packedInDynamicAtlas) parts.push('dynamic atlas');
        return parts.join(' · ');
      },
    },
    {
      name: 'Texture ID',
      key: 'textureId',
      readonly: true,
      copy: true,
      get: (c) => getSpriteInfo(c)?.textureUuid || '(none)',
    },
    {
      name: 'Draw scale',
      key: 'scaleVsSource',
      readonly: true,
      get: (c) => {
        const i = getSpriteInfo(c);
        if (!i) return '';
        const d = describeScale(c, i);
        return d.warn ? `⚠ ${d.text} — blurry or oversized source` : d.text;
      },
    },
    { name: 'Type', key: 'spriteType', readonly: true, get: (c) => spriteTypeName(c.type) },
    { name: 'Size Mode', key: 'spriteSizeMode', readonly: true, get: (c) => spriteSizeModeName(c.sizeMode) },
  ],
  'cc.Label': [
    { name: 'String', key: 'string' },
    { name: 'Font Size', key: 'fontSize' },
    { name: 'Line Height', key: 'lineHeight' },
    { name: 'Wrap Text', key: 'enableWrapText' },
  ],
  'cc.RichText': [
    { name: 'String', key: 'string' },
    { name: 'Font Size', key: 'fontSize' },
    { name: 'Line Height', key: 'lineHeight' },
  ],
  'cc.EditBox': [{ name: 'String', key: 'string' }],
  'cc.Camera': [
    { name: 'Zoom Ratio', key: 'zoomRatio' },
    { name: 'Depth', key: 'depth' },
    { name: 'Background', key: 'backgroundColor' },
    { name: 'Align With Screen', key: 'alignWithScreen' },
  ],
  'cc.Button': [{ name: 'Interactable', key: 'interactable' }],
  'cc.Toggle': [{ name: 'Checked', key: 'isChecked' }],
  'cc.ProgressBar': [{ name: 'Progress', key: 'progress' }],
  'cc.Slider': [{ name: 'Progress', key: 'progress' }],
};
