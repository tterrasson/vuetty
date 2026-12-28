// src/components/choiceList.js
// Everything Checkbox and Radiobox have in common
import { h, computed } from 'vue';
import { useComponentTheme } from '@composables/useComponentTheme.js';
import { useNavigableList } from '@composables/useNavigableList.js';
import { getChalkColor } from '@utils/colorUtils.js';
import { boxProps } from '@core/layoutProps.js';
import { RenderHandler, renderHandlerRegistry } from '@core/renderHandlers.js';
import { normalizeOption, renderVerticalOptions, renderHorizontalOptions } from './optionList.js';

const DEFAULT_HEIGHT = 10;

// '[✓]' and the like
const MARK_WIDTH = 3;

let choiceListIdCounter = 0;

/**
 * Define a component choosing among a list of options
 *
 * @param {Object} config
 * @param {string} config.name - Component name; in lowercase, node type and theme key
 * @param {Object} config.modelValue - Definition of the modelValue prop
 * @param {boolean} config.multiple - Whether modelValue is an array of selected values
 * @param {'initial'|'never'} config.highlightSelected - See useNavigableList()
 */
export function defineChoiceList({ name, modelValue, multiple, highlightSelected }) {
  const type = name.toLowerCase();

  return {
    name,
    props: {
      // v-model
      modelValue,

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
      direction: {
        type: String,
        default: 'vertical',
        validator: (val) => ['vertical', 'horizontal'].includes(val)
      },
      itemSpacing: {
        type: Number,
        default: 2
      },

      // State
      disabled: {
        type: Boolean,
        default: false
      },

      // Styling
      color: String,
      bg: String,
      borderColor: String,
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
      },
      // Include common layout props (padding, margin, dimensions)
      ...boxProps
    },

    emits: ['update:modelValue', 'change', 'focus', 'blur'],

    setup(props, { emit }) {
      const { theme, themed } = useComponentTheme(type, props);

      // Generate unique component ID
      const componentId = `${type}-${++choiceListIdCounter}`;

      const items = computed(() => props.options.map(normalizeOption));

      const navigation = useNavigableList({
        items,
        height: computed(() => props.height ?? DEFAULT_HEIGHT),
        modelValue: computed(() => props.modelValue),
        emit,
        componentId,
        disabled: computed(() => props.disabled),
        multiple: computed(() => multiple),
        horizontal: computed(() => props.direction === 'horizontal'),
        highlightSelected
      });

      return () => {
        // Resolve colors from theme inside render function for reactivity
        const color = themed('color');

        return h(type, {
          ...props,
          height: props.height ?? DEFAULT_HEIGHT,
          options: items.value,
          _componentId: componentId,
          _clickable: true,
          highlightedIndex: navigation.highlightedIndex.value,
          selectedIndex: navigation.selectedIndex.value,
          scrollOffset: navigation.scrollOffset.value,
          isFocused: navigation.isFocused.value,
          focusColor: themed('focusColor', 'cyan'),
          selectedColor: themed('selectedColor', 'green'),
          highlightColor: themed('highlightColor', 'yellow'),
          color,
          borderColor: themed('borderColor', color),
          // Reactive dependency: when the theme changes, Vue re-renders
          _themeVersion: theme?.version || 0
        });
      };
    }
  };
}

/**
 * Render a list of choices
 *
 * @param {Object} props - Props of the component
 * @param {Object} config
 * @param {Function} config.isSelected - (option, index) => boolean
 * @param {string} config.checked - Mark of a selected option
 * @param {string} config.unchecked - Mark of any other option
 * @param {string} config.action - What selecting does, for the default hint
 */
export function renderChoiceList(props, { isSelected, checked, unchecked, action }) {
  const { direction = 'vertical', selectedColor = 'green', borderColor } = props;
  const isHorizontal = direction === 'horizontal';

  const checkedMark = getChalkColor(selectedColor).bold(checked);
  const renderMark = (option) => option.isSelected ? checkedMark : unchecked;
  const defaultHint =
    `${isHorizontal ? '←→' : '↑↓'} Navigate • Space/Enter to ${action} • Tab to next field`;

  if (isHorizontal) {
    return renderHorizontalOptions(props, { isSelected, renderIndicator: renderMark, defaultHint });
  }

  // Layout of a row: space, mark, space, label, space
  return renderVerticalOptions(props, {
    isSelected,
    renderIndicator: (option) => ` ${renderMark(option)} `,
    indicatorWidth: MARK_WIDTH + 2,
    rightPadding: 1,
    minContentWidth: 1,
    widthOverhead: MARK_WIDTH + 3,
    borderColor,
    defaultHint
  });
}

/**
 * Register the render handler of a component made with defineChoiceList()
 */
export function registerChoiceList(component, render) {
  renderHandlerRegistry.register(component.name.toLowerCase(), new ChoiceListRenderHandler(render));
}

class ChoiceListRenderHandler extends RenderHandler {
  constructor(renderFn) {
    super();
    this.renderFn = renderFn;
  }

  render(ctx) {
    const width = ctx.getEffectiveWidth();
    if (ctx.props.direction === 'horizontal') return this.renderFn(ctx.getSizedProps(width));

    // Borders are drawn outside of the width given to the renderer
    return this.renderFn(ctx.getSizedProps(width === null ? null : Math.max(1, width - 2)));
  }
}
