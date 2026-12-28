// src/components/Radiobox.js
import { defineChoiceList, registerChoiceList, renderChoiceList } from './choiceList.js';

/**
 * Radiobox component - Interactive single-select radio list
 */
const Radiobox = defineChoiceList({
  name: 'Radiobox',
  // Selected value
  modelValue: {
    type: [String, Number, Object],
    default: null
  },
  multiple: false,
  highlightSelected: 'initial'
});

export default Radiobox;

/**
 * Render function
 */
export function renderRadiobox(props) {
  const { modelValue = null, selectedIndex = -1 } = props;

  return renderChoiceList(props, {
    isSelected: (option, index) => index === selectedIndex || option.value === modelValue,
    checked: '(●)',
    unchecked: '( )',
    action: 'select'
  });
}

registerChoiceList(Radiobox, renderRadiobox);
