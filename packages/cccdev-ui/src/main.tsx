import { render } from 'preact';
import { effect } from '@preact/signals';
import { App } from './components/App';
import { devtoolsOpen, highlightEnabled, selectedNode } from './store';
import { initHighlight, setHighlightTarget } from './adapter';
import { initPersist } from './persist';
import './style.css';

// 等待 DOM 就绪后挂载
function mount() {
  const container = document.getElementById('cc-devtools-root');
  if (container) {
    render(<App />, container);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount);
} else {
  mount();
}

// Deselect when clicking anywhere outside the devtools (game view...) or pressing Esc,
// so the selection outline never lingers like a stuck hover effect.
const KEEP_SELECTION = '#cc-devtools, .ccdev-toggle, .profiler-float, .toolbar';
document.addEventListener(
  'pointerdown',
  (e) => {
    if (!devtoolsOpen.value || !selectedNode.value) return;
    if ((e.target as Element | null)?.closest?.(KEEP_SELECTION)) return;
    selectedNode.value = null;
  },
  true,
);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !devtoolsOpen.value) return;
  const el = document.activeElement as HTMLElement | null;
  if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) el.blur();
  selectedNode.value = null;
});

initPersist();

// Outline the selected node in the game view while the panel is open
initHighlight();
effect(() => {
  setHighlightTarget(devtoolsOpen.value && highlightEnabled.value ? selectedNode.value : null);
});
