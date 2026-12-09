import { cc } from './cc';

/** True for a cc.Color instance (same check on 2.x and 3.x). */
export function isColor(v: any): boolean {
  const C = cc()?.Color;
  return !!v && typeof v === 'object' && ((C && v instanceof C) || v.__classname__ === 'cc.Color');
}

/** cc.Color -> `#rrggbb` for <input type=color>. 2.x returns '#rrggbb', some 3.x builds 'rrggbb'. */
export function colorToHex(color: any): string {
  const hex = String(color.toHEX('#rrggbb'));
  return hex.startsWith('#') ? hex : `#${hex}`;
}

export function hexToColor(hex: string): any {
  return new (cc().Color)().fromHEX(hex);
}
