import { cc } from '../cc';
import { bridgeAvailable, bridgePath } from '../bridge';
import type { AssetEntry } from '../types';

/**
 * Asset info for 2.x sprites, read from the running engine (Browser Preview).
 *
 * Facts verified against 2.4.15 preview:
 *  - `spriteFrame.name` is the frame name (= the image file name for a single-image asset).
 *  - Frames can be re-packed into the runtime dynamic atlas: `_texture` is then a RenderTexture with
 *    no uuid, and the REAL source texture lives in `spriteFrame._original._texture`.
 *  - Asset-bundle assets (e.g. bundle "res") expose a bundle-relative `path`; assets in the default
 *    bundle expose none, so the original db:// path is unknown at runtime.
 */

export interface SpriteInfo {
  frameName: string;
  uuid: string;
  /** Project path from the editor bridge (`assets/...png`), else ''. */
  projectPath: string;
  /** "bundle:path" when the engine knows it, else ''. */
  bundlePath: string;
  /** Source texture of the frame (the real image, not the dynamic atlas). */
  textureUuid: string;
  textureExt: string;
  textureSize: string;
  /** Size of the frame rect in the source image. */
  frameSize: string;
  frameW: number;
  frameH: number;
  packedInDynamicAtlas: boolean;
  rotated: boolean;
  trimmed: boolean;
}

function lookupBundlePath(uuid: string): string {
  const c = cc();
  if (!uuid || !c?.assetManager?.bundles) return '';
  let found = '';
  c.assetManager.bundles.forEach((b: any, name: string) => {
    if (found) return;
    const info = b.getAssetInfo?.(uuid);
    if (info?.path) found = `${name}:${info.path}`;
  });
  return found;
}

/** Why `projectPath` is empty, for the UI. */
export const bridgeHint = (): string =>
  bridgeAvailable() ? '(not in the asset db)' : '(editor bridge not running)';

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function getSpriteInfo(sprite: any): SpriteInfo | null {
  const sf = sprite?.spriteFrame;
  if (!sf) return null;
  const original = sf._original; // present when re-packed into the dynamic atlas
  const tex = original ? original._texture : sf._texture;
  const os = sf._originalSize;
  const rect = sf._rect;
  const w = os?.width ?? rect?.width ?? 0;
  const h = os?.height ?? rect?.height ?? 0;
  return {
    frameName: sf.name ?? '',
    uuid: sf._uuid ?? '',
    projectPath: bridgePath(tex?._uuid) ?? bridgePath(sf._uuid) ?? '',
    bundlePath: lookupBundlePath(sf._uuid),
    textureUuid: tex?._uuid ?? '',
    textureExt: tex?._native ?? '',
    textureSize: tex ? `${tex.width}×${tex.height}` : '',
    frameSize: `${fmt(w)}×${fmt(h)}`,
    frameW: w,
    frameH: h,
    packedInDynamicAtlas: !!original,
    rotated: !!sf._rotated,
    trimmed: !!(rect && os && (rect.width !== os.width || rect.height !== os.height)),
  };
}

const enumName = (E: any, v: number): string => (E && E[v] !== undefined ? String(E[v]) : String(v));

/** One-line summary of the sprite's drawn size vs its source image (flags blurry / wasteful scaling). */
export function describeScale(sprite: any, info: SpriteInfo): { text: string; warn: boolean } {
  const n = sprite.node;
  if (!info.frameW || !info.frameH) return { text: '—', warn: false };
  const sx = (n.width * Math.abs(n.scaleX)) / info.frameW;
  const sy = (n.height * Math.abs(n.scaleY)) / info.frameH;
  const worst = Math.max(sx, sy);
  const best = Math.min(sx, sy);
  const text = `${sx.toFixed(2)}× / ${sy.toFixed(2)}×  (${fmt(n.width)}×${fmt(n.height)} drawn)`;
  // >1.5x upscaled = blurry; <0.5x = source is much bigger than needed (memory waste)
  const type = sprite.type; // SLICED/TILED stretch by design
  const stretches = type === 1 || type === 2;
  return { text, warn: !stretches && (worst > 1.5 || best < 0.5) };
}

export const spriteTypeName = (t: number) => enumName(cc()?.Sprite?.Type, t);
export const spriteSizeModeName = (m: number) => enumName(cc()?.Sprite?.SizeMode, m);

/** Snapshot of `cc.assetManager.assets` (everything currently cached in the engine). */
export function listCachedAssets(): AssetEntry[] {
  const c = cc();
  const out: AssetEntry[] = [];
  if (!c?.assetManager?.assets) return out;
  // Textures carry no name of their own: borrow the name of a SpriteFrame that uses them.
  const frameNameByTexture = new Map<string, string>();
  c.assetManager.assets.forEach((asset: any) => {
    if (c.js?.getClassName?.(asset) !== 'cc.SpriteFrame') return;
    const tex = asset._original ? asset._original._texture : asset._texture;
    if (tex?._uuid && !frameNameByTexture.has(tex._uuid)) frameNameByTexture.set(tex._uuid, asset.name);
  });
  c.assetManager.assets.forEach((asset: any, uuid: string) => {
    const type: string = c.js?.getClassName?.(asset) || asset?.constructor?.name || '?';
    const isTex = type === 'cc.Texture2D' || type === 'cc.RenderTexture';
    const w = isTex ? asset.width | 0 : 0;
    const h = isTex ? asset.height | 0 : 0;
    const path = bridgePath(uuid) || lookupBundlePath(uuid);
    const native = isTex && asset._uuid ? String(asset.nativeUrl || '') : '';
    out.push({
      uuid,
      path,
      name: asset?.name || frameNameByTexture.get(uuid) || path.split(/[/:]/).pop() || `${type.replace(/^cc\./, '')} ${uuid.slice(0, 8)}`,
      type,
      dims: isTex ? `${w}×${h}` : '',
      bytes: isTex ? w * h * 4 : 0,
      refCount: typeof asset?.refCount === 'number' ? asset.refCount : 0,
      thumbUrl: /\.(png|jpe?g|webp|gif|bmp)$/i.test(native) ? native : '',
    });
  });
  return out;
}
