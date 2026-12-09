import { useEffect } from 'preact/hooks';
import { useSignal, useComputed } from '@preact/signals';
import { listAssets, type AssetEntry } from '../adapter';

const MAX_ROWS = 300;

function fmtBytes(b: number): string {
  if (!b) return '';
  if (b >= 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(b / 1024))} KB`;
}

const shortType = (t: string) => t.replace(/^cc\./, '');

/** Everything in the engine's asset cache: what is loaded, how big, where it came from. */
export function AssetsPanel() {
  const entries = useSignal<AssetEntry[]>([]);
  const query = useSignal('');
  const typeFilter = useSignal('all');
  const copied = useSignal('');

  useEffect(() => {
    const refresh = () => (entries.value = listAssets());
    refresh();
    const id = setInterval(refresh, 1000);
    return () => clearInterval(id);
  }, []);

  const types = useComputed(() => {
    const counts = new Map<string, number>();
    for (const e of entries.value) counts.set(e.type, (counts.get(e.type) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  });

  const rows = useComputed(() => {
    const q = query.value.trim().toLowerCase();
    const t = typeFilter.value;
    const list = entries.value.filter(
      (e) =>
        (t === 'all' || e.type === t) &&
        (!q ||
          e.name.toLowerCase().includes(q) ||
          e.path.toLowerCase().includes(q) ||
          e.uuid.toLowerCase().includes(q)),
    );
    // biggest first, then by name
    return list.sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));
  });

  const totalTexBytes = useComputed(() =>
    entries.value.filter((e) => e.type === 'cc.Texture2D').reduce((s, e) => s + e.bytes, 0),
  );
  const texCount = useComputed(() => entries.value.filter((e) => e.type === 'cc.Texture2D').length);

  const copy = (uuid: string) => {
    navigator.clipboard?.writeText(uuid);
    copied.value = uuid;
    setTimeout(() => {
      if (copied.value === uuid) copied.value = '';
    }, 900);
  };

  return (
    <div class="assets-panel">
      <div class="panel-header">
        Assets
        <span class="assets-summary">
          {entries.value.length} cached · {texCount.value} textures ≈ {fmtBytes(totalTexBytes.value) || '0 KB'}
        </span>
      </div>
      <div class="tree-search-bar">
        <span class="tree-search-icon">⌕</span>
        <input
          class="tree-search-input"
          placeholder="Search name / path / uuid…"
          value={query.value}
          onInput={(e) => (query.value = (e.target as HTMLInputElement).value)}
        />
      </div>
      <div class="asset-chips">
        <button class={`asset-chip${typeFilter.value === 'all' ? ' active' : ''}`} onClick={() => (typeFilter.value = 'all')}>
          All
        </button>
        {types.value.map(([t, n]) => (
          <button
            key={t}
            class={`asset-chip${typeFilter.value === t ? ' active' : ''}`}
            onClick={() => (typeFilter.value = t)}
          >
            {shortType(t)} {n}
          </button>
        ))}
      </div>
      <div class="asset-scroll">
        {rows.value.length === 0 && <div class="tree-empty">No assets</div>}
        {rows.value.slice(0, MAX_ROWS).map((e) => (
          <div
            class="asset-row"
            key={e.uuid}
            title={`${e.path || e.name}\n${e.uuid}\n(click to copy uuid)`}
            onClick={() => copy(e.uuid)}
          >
            <div class="asset-thumb">{e.thumbUrl && <img src={e.thumbUrl} loading="lazy" />}</div>
            <div class="asset-main">
              <div class="asset-name">{e.name || '(unnamed)'}</div>
              <div class="asset-sub">{e.path || shortType(e.type)}</div>
            </div>
            <div class="asset-meta">
              {copied.value === e.uuid ? (
                <span class="asset-copied">copied ✓</span>
              ) : (
                <>
                  <div>{e.dims || shortType(e.type)}</div>
                  <div class="asset-sub">{fmtBytes(e.bytes)}</div>
                </>
              )}
            </div>
          </div>
        ))}
        {rows.value.length > MAX_ROWS && (
          <div class="tree-empty">
            Showing {MAX_ROWS} of {rows.value.length} — refine the search
          </div>
        )}
      </div>
    </div>
  );
}
