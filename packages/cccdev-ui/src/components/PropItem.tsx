import { useRef, useEffect } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import { isColor, colorToHex, hexToColor } from '../adapter';

interface PropItemProps {
  model: any;
  propName: string;
  propKey: string;
  readonly?: boolean;
  copy?: boolean;
}

function getPropType(value: any): string {
  if (value === null || value === undefined) return 'unknown';
  if (isColor(value)) return 'cc.Color';
  if (typeof value === 'object' && value.__classname__) return value.__classname__;
  return typeof value;
}

/** Short readable text for object values the panel cannot edit (nodes, assets, vectors, arrays). */
function describeValue(v: any): string {
  if (v === null) return 'null';
  if (v === undefined) return 'undefined';
  if (Array.isArray(v)) return `Array(${v.length})`;
  if (typeof v === 'function') return 'function';
  if (typeof v !== 'object') return String(v);
  const cn = v.__classname__ || v.constructor?.name || 'Object';
  if (typeof v.name === 'string') return `${cn} "${v.name}"`; // Node, Component, Asset
  const f = (n: number) => parseFloat(n.toFixed(2));
  if (typeof v.x === 'number' && typeof v.y === 'number') {
    return `(${f(v.x)}, ${f(v.y)}${typeof v.z === 'number' ? `, ${f(v.z)}` : ''})`;
  }
  if (typeof v.width === 'number' && typeof v.height === 'number') return `${f(v.width)}×${f(v.height)}`;
  return cn;
}

function formatNum(v: number): string {
  return Number.isInteger(v) ? String(v) : parseFloat(v.toFixed(3)).toString();
}

/**
 * 数字输入框：非受控 + onInput 实时写入。
 * 用 ref 在外部 tick 变化时手动同步显示值（仅在未聚焦时同步，避免打断输入）。
 */
function NumberInput({ model, propKey }: { model: any; propKey: string }) {
  const ref = useRef<HTMLInputElement>(null);

  // 同步外部值到输入框（未聚焦时才更新，避免覆盖正在输入的内容）
  useEffect(() => {
    const el = ref.current;
    if (!el || document.activeElement === el) return;
    const external = model[propKey];
    if (parseFloat(el.value) !== external) {
      el.value = formatNum(external);
    }
  });

  return (
    <input
      ref={ref}
      type="number"
      class="prop-input"
      defaultValue={formatNum(model[propKey])}
      step="0.1"
      onInput={(e) => {
        const v = parseFloat((e.target as HTMLInputElement).value);
        if (!isNaN(v)) model[propKey] = v;
      }}
    />
  );
}

function StringInput({ model, propKey }: { model: any; propKey: string }) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || document.activeElement === el) return;
    const external = String(model[propKey] ?? '');
    if (el.value !== external) el.value = external;
  });

  return (
    <input
      ref={ref}
      type="text"
      class="prop-input"
      defaultValue={model[propKey]}
      onInput={(e) => {
        model[propKey] = (e.target as HTMLInputElement).value;
      }}
    />
  );
}

/** Info row: selectable text (+ optional copy button). */
function InfoText({ value, copy }: { value: any; copy?: boolean }) {
  const text = value === undefined || value === null ? '' : typeof value === 'object' ? describeValue(value) : String(value);
  const done = useSignal(false);
  return (
    <div class="prop-info">
      <span class={`prop-info-text${text.startsWith('⚠') ? ' warn' : ''}`} title={text}>
        {text || '—'}
      </span>
      {copy && text && (
        <button
          class="icon-btn"
          title="Copy"
          onClick={() => {
            navigator.clipboard?.writeText(text);
            done.value = true;
            setTimeout(() => (done.value = false), 800);
          }}
        >
          {done.value ? '✓' : '⧉'}
        </button>
      )}
    </div>
  );
}

export function PropItem({ model, propName, propKey, readonly, copy }: PropItemProps) {
  const value = model[propKey];
  const type = getPropType(value);

  if (readonly) {
    return (
      <div class="prop-row">
        <span class="prop-name">{propName}</span>
        <div class="prop-value">
          <InfoText value={value} copy={copy} />
        </div>
      </div>
    );
  }

  return (
    <div class="prop-row">
      <span class="prop-name">{propName}</span>
      <div class="prop-value">
        {type === 'number' && <NumberInput model={model} propKey={propKey} />}
        {type === 'string' && <StringInput model={model} propKey={propKey} />}
        {type === 'boolean' && (
          <input
            type="checkbox"
            class="prop-checkbox"
            checked={value}
            onChange={(e) => {
              model[propKey] = (e.target as HTMLInputElement).checked;
            }}
          />
        )}
        {type === 'cc.Color' && (
          <input
            type="color"
            class="prop-color"
            value={colorToHex(value)}
            onChange={(e) => {
              model[propKey] = hexToColor((e.target as HTMLInputElement).value);
            }}
          />
        )}
        {!['number', 'string', 'boolean', 'cc.Color'].includes(type) && (
          <span class="prop-unknown">{describeValue(value)}</span>
        )}
      </div>
    </div>
  );
}
