import { useSignal } from '@preact/signals';
import { PropItem } from './PropItem';
import { getComponentViewModel, outputToConsole } from '../adapter';

interface ComponentPanelProps {
  name: string;
  component: any;
  updateKey: number;
}

export function ComponentPanel({ name, component, updateKey: _updateKey }: ComponentPanelProps) {
  const collapsed = useSignal(false);
  const model = getComponentViewModel(name, () => component);

  return (
    <div class="comp-panel">
      <div
        class="comp-header"
        onClick={() => {
          collapsed.value = !collapsed.value;
        }}
      >
        <input
          type="checkbox"
          class="comp-enabled"
          checked={component?.enabled}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            if (component) component.enabled = (e.target as HTMLInputElement).checked;
          }}
        />
        <span class="comp-name">{name}</span>
        <span class="comp-arrow">{collapsed.value ? '›' : '⌄'}</span>
        <button
          class="icon-btn"
          title="Log to console (window.tempN)"
          onClick={(e) => {
            e.stopPropagation();
            outputToConsole(component);
          }}
        >
          &gt;
        </button>
      </div>
      {!collapsed.value && model && (
        <div class="comp-props">
          {model.props.map((prop) => (
            <PropItem
              key={prop.key}
              model={model}
              propName={prop.name}
              propKey={prop.key}
              readonly={prop.readonly}
              copy={prop.copy}
            />
          ))}
        </div>
      )}
      {!collapsed.value && !model && <div class="comp-empty">(no editable properties)</div>}
    </div>
  );
}
