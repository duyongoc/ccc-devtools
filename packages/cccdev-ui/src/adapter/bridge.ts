/**
 * Client for the optional `ccc-devtools-bridge` editor extension (2.x): resolves asset uuid ->
 * project path (e.g. `assets/res/ui/unit.png`). Everything degrades silently when the extension is
 * not installed / the editor is not running: `bridgePath` just returns undefined.
 */
const URL_BASE = 'http://127.0.0.1:7457';
const BATCH_DELAY_MS = 60;
const RETRY_AFTER_FAIL_MS = 30000;
const MAX_PER_REQUEST = 200;

const cache = new Map<string, string>(); // uuid -> path ('' = editor does not know it)
const pending = new Set<string>();
let timer: number | undefined;
let downUntil = 0;
let up = false;

/** True once the bridge has answered at least once. */
export const bridgeAvailable = (): boolean => up;

/** Cached project path for a uuid. Triggers a (batched) lookup the first time a uuid is asked for. */
export function bridgePath(uuid: string | undefined): string | undefined {
  if (!uuid) return undefined;
  const hit = cache.get(uuid);
  if (hit !== undefined) return hit || undefined;
  if (!pending.has(uuid) && Date.now() >= downUntil) {
    pending.add(uuid);
    if (timer === undefined) timer = window.setTimeout(flush, BATCH_DELAY_MS);
  }
  return undefined;
}

async function flush(): Promise<void> {
  timer = undefined;
  const ids = [...pending].slice(0, MAX_PER_REQUEST);
  ids.forEach((id) => pending.delete(id));
  if (ids.length === 0) return;
  const ctl = new AbortController();
  const t = window.setTimeout(() => ctl.abort(), 2000);
  try {
    const res = await fetch(`${URL_BASE}/paths?uuids=${ids.join(',')}`, { signal: ctl.signal });
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()) as Record<string, string>;
    up = true;
    for (const id of ids) cache.set(id, data[id] ?? '');
  } catch {
    up = false;
    downUntil = Date.now() + RETRY_AFTER_FAIL_MS;
    pending.clear();
  } finally {
    clearTimeout(t);
    if (pending.size > 0 && timer === undefined) timer = window.setTimeout(flush, BATCH_DELAY_MS);
  }
}
