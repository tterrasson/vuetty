// src/components/List.js
import { h, inject, computed } from 'vue';
import { VUETTY_VIEWPORT_STATE_KEY } from '@core/vuettyKeys.js';
import { useComponentTheme } from '@composables/useComponentTheme.js';
import chalk from 'chalk';
import { applyStyles, padLabelToWidth } from '@utils/renderUtils.js';
import { getChalkColor } from '@utils/colorUtils.js';
import { boxProps } from '@core/layoutProps.js';
import { RenderHandler, renderHandlerRegistry } from '@core/renderHandlers.js';
import { normalizeOption } from './optionList.js';
import { maxDisplayWidthOf } from './renderHelpers.js';

let listIdCounter = 0;

/**
 * List component - Static display list (non-interactive)
 */
export default {
  name: 'List',
  props: {
    // Include common layout props first (padding, margin, dimensions)
    // so that List-specific props can override them
    ...boxProps,

    // Items
    items: {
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
      default: undefined
    },
    width: {
      type: Number,
      default: undefined
    },

    // Visual markers
    marker: {
      type: String,
      default: '•'
    },

    // Highlighted item (visual only, not interactive)
    highlightedValue: {
      type: [String, Number, Object],
      default: null
    },

    // Styling
    color: String,
    bg: String,
    highlightColor: {
      type: String,
      default: null
    },
    bold: Boolean,
    dim: Boolean
  },

  setup(props) {
    // Inject viewport state to trigger re-renders on resize
    const viewportState = inject(VUETTY_VIEWPORT_STATE_KEY, null);
    const { themed, themedOrNone } = useComponentTheme('list', props);

    // Generate unique component ID
    const componentId = `list-${++listIdCounter}`;

    // Computed: Normalize items to consistent format
    const normalizedItems = computed(() => {
      return props.items.map(normalizeOption);
    });

    // Render
    return () => {
      // Pass the viewport version through props
      // The viewport version creates a reactive dependency - when it changes, Vue re-renders
      return h('list', {
        ...props,
        _componentId: componentId,
        items: normalizedItems.value,
        highlightColor: themed('highlightColor', 'cyan'),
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
export function renderList(props) {
  const {
    items = [],
    label = '',
    height,
    highlightedValue = null,
    highlightColor = 'cyan',
    marker = '•'
  } = props;

  let output = '';

  // Render label
  if (label) {
    output += applyStyles(label, props) + '\n';
  }

  // If no items
  if (items.length === 0) {
    const emptyText = chalk.dim('(empty list)');
    output += applyStyles(emptyText, props);
    return output;
  }

  // Calculate max width for items
  const maxWidth = maxDisplayWidthOf(items, item => item.label, 20);

  // Determine content width
  // If props.width is provided, use it; otherwise calculate from content
  const contentWidth = props.width ? props.width : (maxWidth + 4);

  // Marker width (2 characters for marker + space)
  const markerWidth = 2;
  const textWidth = contentWidth - markerWidth;

  // Determine how many items to render
  const itemsToRender = height !== undefined ? Math.min(height, items.length) : items.length;

  // Render items
  for (let i = 0; i < itemsToRender; i++) {
    const item = items[i];

    if (item) {
      const isHighlighted = item.value === highlightedValue;
      const itemLabel = item.label;

      // Build indicator
      let indicator = '  ';
      if (isHighlighted) {
        indicator = getChalkColor(highlightColor).bold(`${marker} `);
      }

      // Build item text - pad/truncate to width (unicode-safe)
      let itemText = padLabelToWidth(itemLabel, textWidth);

      // Apply styling
      if (isHighlighted) {
        itemText = getChalkColor(highlightColor)(itemText);
      } else {
        itemText = applyStyles(itemText, props);
      }

      output += indicator + itemText + '\n';
    }
  }

  // Remove trailing newline
  output = output.slice(0, -1);

  // Show count indicator if there are more items than displayed
  if (height !== undefined && items.length > height) {
    const total = items.length;
    output += '\n' + chalk.dim(`[showing ${height} of ${total} items]`);
  }

  return output;
}

/**
 * Render handler for list
 */
class ListRenderHandler extends RenderHandler {
  render(ctx) {
    return renderList(ctx.getSizedProps());
  }
}

renderHandlerRegistry.register('list', new ListRenderHandler());
