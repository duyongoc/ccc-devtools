import { useComputed } from '@preact/signals';
import { selectedNode, updateTick, highlightEnabled } from '../store';
import {
  type ComponentViewModel,
  isValid,
  getComponents,
  outputToConsole,
  capabilities,
  createNodeModel,
  flashNode,
} from '../adapter';
import { PropItem } from './PropItem';
import { ComponentPanel } from './ComponentPanel';

// Created lazily: the adapter only exists once the engine has loaded.
let nodeModel: ComponentViewModel | null = null;

export function PropPanel() {
  const node = useComputed(() => selectedNode.value);
  const tick = useComputed(() => updateTick.value);

  if (!node.value || !isValid(node.value)) {
    return (
      <div class="prop-panel">
        <div class="panel-header">Properties</div>
        <div class="prop-empty">No node selected</div>
      </div>
    );
  }

  const ccNode = node.value;
  const components = getComponents(ccNode);
  nodeModel ??= createNodeModel(() => selectedNode.value);
  const model = nodeModel;
  const persistent = capabilities().persistentHighlight;

  return (
    <div class="prop-panel">
      <div class="panel-header">Properties</div>
      <div class="prop-scroll">
        {/* Base node properties */}
        <div class="comp-panel">
          <div class="comp-header">
            <input
              type="checkbox"
              class="comp-enabled"
              checked={ccNode.active}
              onChange={(e) => {
                ccNode.active = (e.target as HTMLInputElement).checked;
              }}
            />
            <span class="comp-name">Node</span>
            <div style="flex:1" />
            <button
              class={`icon-btn${persistent && highlightEnabled.value ? ' active' : ''}`}
              title={persistent ? 'Toggle highlight in game view' : 'Flash node in game view'}
              onClick={() => {
                if (persistent) highlightEnabled.value = !highlightEnabled.value;
                else flashNode(ccNode);
              }}
            >
              ⊡
            </button>
            <button class="icon-btn" title="Log to console (window.tempN)" onClick={() => outputToConsole(ccNode)}>
              &gt;
            </button>
          </div>
          <div class="comp-props">
            {model.props.map((prop) => (
              <PropItem key={prop.key} model={model} propName={prop.name} propKey={prop.key} />
            ))}
          </div>
        </div>

        <div class="divider" />

        {/* Components */}
        {components.map(({ name, target }, i) => (
          <ComponentPanel key={i} name={name} component={target} updateKey={tick.value} />
        ))}
      </div>
    </div>
  );
}
