// src/components/SelectInput.js
import { h, inject, computed } from 'vue';
import { VUETTY_VIEWPORT_STATE_KEY } from '@core/vuettyKeys.js';
import { useComponentTheme } from '@composables/useComponentTheme.js';
import { useNavigableList } from '@composables/useNavigableList.js';
import { getChalkColor } from '@utils/colorUtils.js';
import { boxProps } from '@core/layoutProps.js';
import { RenderHandler, renderHandlerRegistry } from '@core/renderHandlers.js';
import { normalizeOption, renderVerticalOptions } from './optionList.js';

let selectInputIdCounter = 0;

/**
 * SelectInput component - Interactive selection list
 */
export default {
  name: 'SelectInput',
  props: {
    // Include common layout props first (padding, margin, dimensions)
    // so that SelectInput-specific props can override them
    ...boxProps,

    // v-model
    modelValue: {
      type: [String, Number, Object, Array],
      default: null
    },

    // Options
    options: {
      type: Array,
      default: () => []
    },

    // Display
    label: {
      type: String,
      default: ''
    },
    height: {
      type: Number,
      default: 10
    },
    width: {
      type: [Number, String],
      default: undefined
    },

    // Visual markers
    marker: {
      type: String,
      default: '●'
    },
    highlightMarker: {
      type: String,
      default: '▸'
    },

    // State
    disabled: {
      type: Boolean,
      default: false
    },
    multiple: {
      type: Boolean,
      default: false
    },

    // Styling
    color: String,
    bg: String,
    focusColor: {
      type: String,
      default: null
    },
    selectedColor: {
      type: String,
      default: null
    },
    highlightColor: {
      type: String,
      default: null
    },
    bold: Boolean,
    dim: Boolean,
    hint: {
      type: [String, Boolean],
      default: 'default'
    }
  },

  emits: ['update:modelValue', 'change', 'focus', 'blur'],

  setup(props, { emit }) {
    // Inject viewport state to trigger re-renders on resize
    const viewportState = inject(VUETTY_VIEWPORT_STATE_KEY, null);
    const { themed, themedOrNone } = useComponentTheme('selectInput', props);

    // Generate unique component ID
    const componentId = `selectinput-${++selectInputIdCounter}`;

    // Normalize options to consistent format
    const normalizedItems = computed(() => (props.options || []).map(normalizeOption));

    // Use navigable list composable
    const navigation = useNavigableList({
      items: normalizedItems,
      height: computed(() => props.height),
      modelValue: computed(() => props.modelValue),
      emit,
      componentId,
      disabled: computed(() => props.disabled),
      multiple: computed(() => props.multiple)
    });

    // Render
    return () => {
      // Pass the viewport version through props
      // The viewport version creates a reactive dependency - when it changes, Vue re-renders
      return h('selectinput', {
        ...props,
        options: normalizedItems.value,
        _componentId: componentId,
        _clickable: true,
        highlightedIndex: navigation.highlightedIndex.value,
        selectedIndex: navigation.selectedIndex.value,
        selectedIndices: navigation.selectedIndices.value,
        scrollOffset: navigation.scrollOffset.value,
        isFocused: navigation.isFocused.value,
        focusColor: themed('focusColor', 'cyan'),
        selectedColor: themed('selectedColor', 'green'),
        highlightColor: themed('highlightColor', 'yellow'),
        color: themed('color'),
        bg: themedOrNone('bg'),
        _viewportVersion: viewportState ? viewportState.version : 0
      });
    };
  }
};

/**
 * Render function
 */
export function renderSelectInput(props) {
  const {
    modelValue = null,
    selectedIndex = -1,
    selectedIndices = [],
    selectedColor = 'green',
    highlightColor = 'yellow',
    marker = '●',
    highlightMarker = '▸',
    multiple = false
  } = props;

  function isSelected(option, index) {
    if (!multiple) return index === selectedIndex || option.value === modelValue;
    return Array.isArray(modelValue)
      ? modelValue.includes(option.value)
      : selectedIndices.includes(index);
  }

  const selectedIndicator = getChalkColor(selectedColor).bold(`${marker} `);
  const highlightIndicator = getChalkColor(highlightColor).bold(`${highlightMarker} `);

  function renderIndicator(option) {
    if (option.isSelected) return selectedIndicator;
    if (option.isHighlighted) return highlightIndicator;
    return '  ';
  }

  return renderVerticalOptions(props, {
    isSelected,
    renderIndicator,
    indicatorWidth: 2,
    widthOverhead: 4,
    borderColor: props.color,
    defaultHint: multiple
      ? '↑↓ Navigate • Space to toggle • Enter to confirm • Tab to next field'
      : '↑↓ Navigate • Enter to select • Tab to next field'
  });
}

/**
 * Render handler for selectinput
 */
class SelectInputRenderHandler extends RenderHandler {
  render(ctx) {
    const width = ctx.getEffectiveWidth();

    // Borders are drawn outside of the width given to the renderer
    return renderSelectInput(ctx.getSizedProps(width === null ? null : Math.max(1, width - 2)));
  }
}

renderHandlerRegistry.register('selectinput', new SelectInputRenderHandler());
