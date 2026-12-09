import { cc } from '../cc';

/** Persistent per-frame selection outline for 2.x (a cc.Graphics node at the scene root). */
const getScene = (): any => cc()?.director?.getScene?.();

// ── Persistent selection highlight (redrawn every frame) ─────────────────────
export const HL_NAME = '__ccc_highlight__';

const hl: { target: any; node: any; g: any; hooked: boolean } = {
  target: null,
  node: null,
  g: null,
  hooked: false,
};

export const setHighlightTarget = (node: any): void => {
  hl.target = node ?? null;
};

function ensureNode(): any {
  const c = cc();
  const scene = getScene();
  if (!scene) return null;
  if (hl.node && c.isValid(hl.node) && hl.node.parent === scene) return hl.node;
  const n = new c.Node(HL_NAME);
  hl.g = n.addComponent(c.Graphics);
  n.zIndex = c.macro.MAX_ZINDEX;
  scene.addChild(n);
  hl.node = n;
  return n;
}

function update(): void {
  const c = cc();
  const t = hl.target;
  if (t && !c.isValid(t)) hl.target = null;
  if (!hl.target) {
    if (hl.g && c.isValid(hl.g)) hl.g.clear();
    return;
  }
  const n = ensureNode();
  if (!n) return;
  const g = hl.g;
  g.clear();
  if (!t.activeInHierarchy) return;
  n.group = t.group;
  const k = 1 / (c.view.getScaleX() || 1); // keep line width ~constant on screen
  const rect = t.getBoundingBoxToWorld();
  const yellow = new c.Color(255, 212, 0, 255);
  if (rect.width === 0 || rect.height === 0) {
    // zero-size node: draw a cross at its position
    const p = t.convertToWorldSpaceAR(c.v2(0, 0));
    const a = 14 * k;
    g.lineWidth = 4 * k;
    g.strokeColor = c.Color.BLACK;
    g.moveTo(p.x - a, p.y);
    g.lineTo(p.x + a, p.y);
    g.moveTo(p.x, p.y - a);
    g.lineTo(p.x, p.y + a);
    g.stroke();
    g.lineWidth = 2 * k;
    g.strokeColor = yellow;
    g.stroke();
    return;
  }
  g.fillColor = new c.Color(255, 212, 0, 45);
  g.rect(rect.x, rect.y, rect.width, rect.height);
  g.fill();
  g.lineWidth = 4 * k;
  g.strokeColor = c.Color.BLACK;
  g.stroke();
  g.lineWidth = 2 * k;
  g.strokeColor = yellow;
  g.stroke();
}

/** Hook the per-frame redraw once the engine is up. */
export const initHighlight = (): void => {
  const id = setInterval(() => {
    const c = cc();
    if (!c?.director || !c.Director || hl.hooked) return;
    hl.hooked = true;
    clearInterval(id);
    c.director.on(c.Director.EVENT_AFTER_UPDATE, update);
  }, 500);
};
