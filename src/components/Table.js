// src/components/Table.js
import { h, inject, computed } from 'vue';
import { VUETTY_VIEWPORT_STATE_KEY } from '@core/vuettyKeys.js';
import { useComponentTheme } from '@composables/useComponentTheme.js';
import { useNavigableList } from '@composables/useNavigableList.js';
import chalk from 'chalk';
import { measureText, applyStyles, getSpaces } from '@utils/renderUtils.js';
import { renderTableRule, formatTableCell } from '@utils/tableUtils.js';
import { getChalkColor, getChalkColorChain, getChalkBgChain } from '@utils/colorUtils.js';
import { boxProps } from '@core/layoutProps.js';
import { RenderHandler, renderHandlerRegistry } from '@core/renderHandlers.js';
import { resolveHintText, renderNoDataBox, formatScrollIndicator } from './renderHelpers.js';

const DEFAULT_HEIGHT = 10;

let tableIdCounter = 0;

/**
 * Table component - Interactive table with keyboard navigation and row selection
 */
export default {
  name: 'Table',
  props: {
    // v-model - selected row index
    modelValue: {
      type: Number,
      default: null
    },

    // Data
    headers: {
      type: Array,
      default: () => []
    },
    rows: {
      type: Array,
      default: () => []
    },

    // Display
    label: {
      type: String,
      default: ''
    },
    columnWidths: {
      type: Array,
      default: null
    },
    striped: {
      type: Boolean,
      default: true
    },
    showHeader: {
      type: Boolean,
      default: true
    },

    // State
    disabled: {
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
    headerColor: {
      type: String,
      default: null
    },
    stripedColor: {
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

  emits: ['update:modelValue', 'change', 'focus', 'blur', 'select'],

  setup(props, { emit }) {
    const { themed, themedOrNone } = useComponentTheme('table', props);

    // Inject viewport state to trigger re-renders on resize
    const viewportState = inject(VUETTY_VIEWPORT_STATE_KEY, null);

    // Generate unique component ID
    const componentId = `table-${++tableIdCounter}`;

    // Rows are identified by their index
    const items = computed(() => (props.rows || []).map((_row, index) => ({ value: index })));

    const navigation = useNavigableList({
      items,
      height: computed(() => props.height ?? DEFAULT_HEIGHT),
      modelValue: computed(() => props.modelValue),
      emit,
      componentId,
      disabled: computed(() => props.disabled),
      highlightSelected: 'initial',
      typeToJump: false,
      onSelect: (_item, index) => emit('select', { index, row: props.rows[index] })
    });

    // Render
    return () => {
      // Access props.rows and props.headers to create reactive dependencies
      // This ensures Vue re-renders when these arrays change
      const rows = props.rows;
      const headers = props.headers;

      // Pass the viewport version through props
      // The viewport version creates a reactive dependency - when it changes, Vue re-renders
      return h('table', {
        ...props,
        height: props.height ?? DEFAULT_HEIGHT,
        rows: Array.isArray(rows) ? [...rows] : rows,
        headers: Array.isArray(headers) ? [...headers] : headers,
        highlightedIndex: navigation.highlightedIndex.value,
        selectedIndex: navigation.selectedIndex.value,
        scrollOffset: navigation.scrollOffset.value,
        isFocused: navigation.isFocused.value,
        focusColor: themed('focusColor', 'cyan'),
        selectedColor: themed('selectedColor', 'green'),
        highlightColor: themed('highlightColor', 'yellow'),
        headerColor: themed('headerColor', 'white'),
        stripedColor: themed('stripedColor', 'black'),
        color: themed('color'),
        bg: themedOrNone('bg'),
        _componentId: componentId,
        _clickable: true,
        _viewportVersion: viewportState ? viewportState.version : 0
      });
    };
  }
};

/**
 * Helper function
 */
function calculateColumnWidths(headers, rows, manualWidths) {
  if (manualWidths && manualWidths.length > 0) {
    // Clamp manual widths to avoid negative repeat counts downstream
    return manualWidths.map(w => Math.max(0, w));
  }

  const numCols = rows.reduce((max, row) => Math.max(max, row.length), headers.length);
  const widths = Array.from({ length: numCols }, () => 0);

  // Check header widths
  for (let i = 0; i < headers.length; i++) {
    const headerText = String(headers[i] || '');
    widths[i] = Math.max(widths[i], measureText(headerText));
  }

  // Check all row widths
  for (const row of rows) {
    for (let i = 0; i < row.length; i++) {
      const cellText = String(row[i] || '');
      widths[i] = Math.max(widths[i], measureText(cellText));
    }
  }

  // Add padding (1 space on each side)
  return widths.map(w => w + 2);
}

/**
 * Draw one line of cells
 */
function renderRow(values, colWidths, borderStyle, cellStyle) {
  const separator = borderStyle('│');
  let line = separator;

  for (let i = 0; i < colWidths.length; i++) {
    line += cellStyle(formatTableCell(values[i], colWidths[i])) + separator;
  }

  return line + '\n';
}

const identity = (text) => text;

/**
 * Resolve the style of the cells of a data row
 */
function getRowStyle({ isHighlighted, isSelected, isStriped }, { highlightColor, selectedColor, stripedStyle }) {
  if (isHighlighted) return (highlightColor ? getChalkColor(highlightColor) : chalk).bold.inverse;
  if (isSelected) return (selectedColor ? getChalkColor(selectedColor) : chalk).bold;
  if (isStriped) return stripedStyle;
  return identity;
}

/**
 * Helper function
 */
function renderEmptyRow(colWidths, borderStyle) {
  let line = borderStyle('│');

  for (let i = 0; i < colWidths.length; i++) {
    line += getSpaces(colWidths[i]) + borderStyle('│');
  }

  return line + '\n';
}

/**
 * Resolve the border style (bold when active); unknown colors leave it unstyled
 */
function getBorderStyle(isActive, focusColor, color) {
  const style = getChalkColorChain(isActive ? focusColor : color) || chalk;
  return isActive ? style.bold : style;
}

/**
 * Helper function
 */
function renderEmptyTable(isFocused, focusColor, props) {
  const borderStyle = getBorderStyle(isFocused, focusColor, props.color);

  return renderNoDataBox(borderStyle, 'No data');
}

/**
 * Render function
 */
export function renderTable(props) {
  const {
    headers = [],
    rows = [],
    label = '',
    height = DEFAULT_HEIGHT,
    highlightedIndex = 0,
    selectedIndex = -1,
    scrollOffset = 0,
    isFocused = false,
    showHeader = true,
    striped = true,
    columnWidths = null,
    focusColor = 'cyan',
    selectedColor = 'green',
    highlightColor = 'yellow',
    headerColor = 'white',
    stripedColor = 'black',
    disabled = false,
    hint = 'default'
  } = props;

  let output = '';

  // Render label if provided
  if (label) {
    const labelText = isFocused && !disabled ? chalk.bold(label) : label;
    output += applyStyles(labelText, props) + '\n';
  }

  // Handle empty table
  if (headers.length === 0 && rows.length === 0) {
    return output + renderEmptyTable(isFocused, focusColor, props);
  }

  // Calculate column widths
  const colWidths = calculateColumnWidths(headers, rows, columnWidths);

  // Determine border style (bold when focused)
  const borderStyle = getBorderStyle(isFocused && !disabled, focusColor, props.color);
  const rowColors = {
    highlightColor,
    selectedColor,
    stripedStyle: getChalkBgChain(stripedColor) || chalk.bgBlack
  };

  // Render top border
  output += borderStyle(renderTableRule(colWidths, 'top')) + '\n';

  // Render header row
  if (showHeader && headers.length > 0) {
    const headerStyle = headerColor ? getChalkColor(headerColor).bold : chalk.bold;
    output += renderRow(headers, colWidths, borderStyle, headerStyle);
    output += borderStyle(renderTableRule(colWidths, 'middle')) + '\n';
  }

  const visibleHeight = height ?? DEFAULT_HEIGHT;

  // Render data rows (with scrolling)
  const visibleRows = rows.slice(scrollOffset, scrollOffset + visibleHeight);

  for (let i = 0; i < visibleHeight; i++) {
    const globalIndex = scrollOffset + i;
    const row = visibleRows[i];

    if (row) {
      const rowStyle = getRowStyle({
        isHighlighted: isFocused && !disabled && globalIndex === highlightedIndex,
        isSelected: globalIndex === selectedIndex,
        isStriped: striped && globalIndex % 2 === 1
      }, rowColors);

      output += renderRow(row, colWidths, borderStyle, rowStyle);
    } else {
      // Empty row placeholder
      output += renderEmptyRow(colWidths, borderStyle);
    }
  }

  // Render bottom border
  output += borderStyle(renderTableRule(colWidths, 'bottom')) + '\n';

  // Helper text
  if (isFocused && !disabled) {
    const hintText = resolveHintText(
      hint,
      '↑↓ Navigate • Enter/Space to select • Tab to next field'
    );

    if (hintText) {
      output += chalk.dim(hintText) + '\n';
    }
  }

  // Scroll indicator
  if (rows.length > visibleHeight) {
    output += chalk.dim(formatScrollIndicator(scrollOffset, visibleHeight, rows.length, 'rows')) + '\n';
  }

  return output;
}

/**
 * Render handler for table
 */
class TableRenderHandler extends RenderHandler {
  render(ctx) {
    return renderTable(ctx.props);
  }
}

renderHandlerRegistry.register('table', new TableRenderHandler());
