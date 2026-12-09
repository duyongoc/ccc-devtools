import { effect } from '@preact/signals';
import { expandedUuids, selectedNode, treeData, type TreeNode } from './store';
import { getNodeId, isValid, resolveNodeByPath } from './adapter';

/**
 * Keep the tree expansion + selected node across browser reloads (upstream issue #24).
 * Ids are not stable for runtime-created nodes, so state is stored as NAME paths
 * (e.g. ["Canvas","ui","popup"]) and mapped back to ids once the tree is rebuilt.
 */
const KEY = 'cc_devtools_state';
const RETRY_LIMIT = 60; // ~15 s of 250 ms ticks: the scene may still be loading

interface Saved {
  expanded: string[][];
  selected: string[] | null;
}

let restoring = false;
let selectionPending = true;
let attempts = 0;
let lastSceneId = '';

function load(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    return s && Array.isArray(s.expanded) ? s : null;
  } catch {
    return null;
  }
}

function idToNames(tree: TreeNode[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const walk = (nodes: TreeNode[], names: string[]) => {
    for (const n of nodes) {
      const p = [...names, n.name];
      map.set(n.uuid, p);
      walk(n.children, p);
    }
  };
  walk(tree, []);
  return map;
}

/** Follow a name path down the tree; returns the node at the end (or null). */
function findByNames(tree: TreeNode[], names: string[]): TreeNode | null {
  let level = tree;
  let found: TreeNode | null = null;
  for (const name of names) {
    found = level.find((n) => n.name === name) ?? null;
    if (!found) return null;
    level = found.children;
  }
  return found;
}

function save() {
  const map = idToNames(treeData.value);
  const sel = selectedNode.value;
  const state: Saved = {
    expanded: [...expandedUuids.value].map((id) => map.get(id)).filter((p): p is string[] => !!p),
    selected: sel && isValid(sel) ? (map.get(getNodeId(sel)) ?? null) : null,
  };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage full / disabled */
  }
}

/** Persist on user actions only (never on tree rebuilds, so a loading scene can't wipe the saved state). */
export function initPersist() {
  effect(() => {
    expandedUuids.value;
    const sel = selectedNode.value;
    if (restoring) return;
    if (sel === null && selectionPending) {
      // initial null before restore finished: don't overwrite
      return;
    }
    save();
  });
  let first = true;
  selectedNode.subscribe(() => {
    if (first) {
      first = false; // subscribe() fires once immediately with the current value
      return;
    }
    if (!restoring) selectionPending = false; // the user picked/cleared something: stop auto-restoring
  });
}

/** Call after every tree rebuild. */
export function restoreState(sceneId: string) {
  const tree = treeData.value;
  if (tree.length === 0) return;
  const saved = load();
  if (!saved) {
    selectionPending = false;
    return;
  }
  restoring = true;
  try {
    // Expansion: re-apply whenever the scene changes (names matter, not ids).
    if (sceneId !== lastSceneId) {
      lastSceneId = sceneId;
      const next = new Set(expandedUuids.value);
      for (const names of saved.expanded) {
        for (let i = 1; i <= names.length; i++) {
          const n = findByNames(tree, names.slice(0, i));
          if (n) next.add(n.uuid);
        }
      }
      expandedUuids.value = next;
    }
    // Selection: once per page load, retry while the scene is still loading.
    if (selectionPending) {
      attempts++;
      const target = saved.selected ? findByNames(tree, saved.selected) : null;
      if (target) {
        const node = resolveNodeByPath(target.path);
        if (node) {
          selectedNode.value = node;
          // make sure its ancestors are open
          const next = new Set(expandedUuids.value);
          target.path.slice(0, -1).forEach((id) => next.add(id));
          expandedUuids.value = next;
        }
        selectionPending = false;
      } else if (!saved.selected || attempts >= RETRY_LIMIT) {
        selectionPending = false;
      }
    }
  } finally {
    restoring = false;
  }
}
