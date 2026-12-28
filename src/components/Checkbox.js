// src/components/Checkbox.js
import { defineChoiceList, registerChoiceList, renderChoiceList } from './choiceList.js';

/**
 * Checkbox component - Interactive multi-select checkbox list
 */
const Checkbox = defineChoiceList({
  name: 'Checkbox',
  // Array of selected values
  modelValue: {
    type: Array,
    default: () => []
  },
  multiple: true,
  highlightSelected: 'never'
});

export default Checkbox;

/**
 * Render function
 */
export function renderCheckbox(props) {
  const { modelValue = [] } = props;

  return renderChoiceList(props, {
    isSelected: (option) => Array.isArray(modelValue) && modelValue.includes(option.value),
    checked: '[✓]',
    unchecked: '[ ]',
    action: 'toggle'
  });
}

registerChoiceList(Checkbox, renderCheckbox);
