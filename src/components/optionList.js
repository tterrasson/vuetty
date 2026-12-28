// src/components/optionList.js
// Normalization and rendering shared by the components listing options
import chalk from 'chalk';
import { measureText, applyStyles, getSpaces, padLabelToWidth, wrapItems } from '@utils/renderUtils.js';
import { getChalkColor } from '@utils/colorUtils.js';
import { maxDisplayWidthOf, resolveHintText, renderNoDataBox, formatScrollIndicator } from './renderHelpers.js';

// Narrowest list, whatever the labels
const MIN_LABEL_WIDTH = 20;

/**
 * Normalize an option (object or primitive) to a consistent format
 */
export function normalizeOption(option, index) {
  if (typeof option === 'object' && option !== null) {
    return {
      value: option.value !== undefined ? option.value : index,
      // Use ?? so falsy values (0, false, '') don't degrade to '[object Object]'
      label: String(option.label ?? option.value ?? option),
      disabled: option.disabled || false
    };
  }
  return {
    value: option,
    label: String(option),
    disabled: false
  };
}

function getOptionLabel(option) {
  return String(option.label ?? option.value);
}

function renderListLabel({ label, isFocused, disabled }, props) {
  if (!label) return '';
  return applyStyles(isFocused && !disabled ? chalk.bold(label) : label, props) + '\n';
}

function styleOption(text, option, { isHighlighted, isSelected, disabled, highlightStyle, selectedStyle }) {
  if (isHighlighted && !disabled) return highlightStyle(text);
  if (isSelected) return selectedStyle(text);
  if (option.disabled) return chalk.dim(text);
  return text;
}

/**
 * Render options as a bordered, scrollable list with one option per row
 *
 * @param {Object} props - Props of the component
 * @param {Object} config - What distinguishes a component from another
 * @param {Function} config.isSelected - (option, index) => boolean
 * @param {Function} config.renderIndicator - ({ isSelected, isHighlighted }) => string
 *   drawn before the label, `indicatorWidth` columns wide
 * @param {number} config.indicatorWidth
 * @param {number} [config.rightPadding=0] - Blank columns after the label
 * @param {number} [config.minContentWidth=0] - Columns kept for the label in a list too narrow for it
 * @param {number} config.widthOverhead - Columns added to the widest label when no width is given
 * @param {string} [config.borderColor] - Border color when not focused
 * @param {string} config.defaultHint
 */
export function renderVerticalOptions(props, config) {
  const {
    options = [],
    label = '',
    height = 10,
    highlightedIndex = 0,
    scrollOffset = 0,
    isFocused = false,
    focusColor = 'cyan',
    selectedColor = 'green',
    highlightColor = 'yellow',
    disabled = false,
    hint = 'default'
  } = props;
  const { indicatorWidth, rightPadding = 0, minContentWidth = 0 } = config;

  // Border style (bold when focused)
  const isActive = isFocused && !disabled;
  const borderColor = isActive ? focusColor : config.borderColor;
  const borderChalk = borderColor ? getChalkColor(borderColor) : chalk;
  const borderStyle = isActive ? borderChalk.bold : borderChalk;

  let output = renderListLabel({ label, isFocused, disabled }, props);

  if (options.length === 0) {
    return output + renderNoDataBox(borderStyle).trimEnd();
  }

  const visibleHeight = height ?? 10;
  // Width inside the borders (at least wide enough for indicator, padding, and min label)
  const minInnerWidth = indicatorWidth + rightPadding + minContentWidth;
  const innerWidth = props.width
    ? Math.max(minInnerWidth, props.width)
    : maxDisplayWidthOf(options, getOptionLabel, MIN_LABEL_WIDTH) + config.widthOverhead;
  const contentWidth = Math.max(minContentWidth, innerWidth - indicatorWidth - rightPadding);
  const rightEdge = borderStyle(getSpaces(rightPadding) + '│');
  const styleCtx = {
    isHighlighted: false,
    isSelected: false,
    disabled,
    highlightStyle: getChalkColor(highlightColor).bold.inverse,
    selectedStyle: getChalkColor(selectedColor).bold
  };

  output += borderStyle('┌' + '─'.repeat(innerWidth) + '┐') + '\n';

  const visibleCount = Math.min(visibleHeight, options.length);
  for (let i = 0; i < visibleCount; i++) {
    const index = scrollOffset + i;
    const option = options[index];

    if (!option) {
      // Empty row to maintain a consistent height
      output += borderStyle('│') + getSpaces(innerWidth) + borderStyle('│') + '\n';
      continue;
    }

    const isHighlighted = isActive && index === highlightedIndex;
    const isSelected = config.isSelected(option, index);
    styleCtx.isHighlighted = isHighlighted;
    styleCtx.isSelected = isSelected;
    const text = styleOption(padLabelToWidth(getOptionLabel(option), contentWidth), option, styleCtx);

    output += borderStyle('│') + config.renderIndicator({ isSelected, isHighlighted }) + text + rightEdge + '\n';
  }

  output += borderStyle('└' + '─'.repeat(innerWidth) + '┘');

  output += renderHint(isActive, hint, config.defaultHint);

  if (options.length > visibleHeight) {
    output += '\n' + chalk.dim(formatScrollIndicator(scrollOffset, visibleHeight, options.length));
  }

  return output;
}

/**
 * Render options side by side, wrapping them to the available width
 *
 * @param {Object} props - Props of the component
 * @param {Object} config - isSelected, renderIndicator and defaultHint: see renderVerticalOptions()
 */
export function renderHorizontalOptions(props, config) {
  const {
    options = [],
    label = '',
    highlightedIndex = 0,
    isFocused = false,
    selectedColor = 'green',
    highlightColor = 'yellow',
    disabled = false,
    width = null,
    itemSpacing = 2,
    hint = 'default'
  } = props;

  const output = renderListLabel({ label, isFocused, disabled }, props);

  if (options.length === 0) {
    return output + chalk.dim('No options');
  }

  const containerWidth = width || (process.stdout.columns || 80);
  const isActive = isFocused && !disabled;
  const styleCtx = {
    isHighlighted: false,
    isSelected: false,
    disabled,
    highlightStyle: getChalkColor(highlightColor).bold.inverse,
    selectedStyle: getChalkColor(selectedColor).bold
  };
  const items = new Array(options.length);
  const widths = new Array(options.length);
  for (let index = 0; index < options.length; index++) {
    const option = options[index];
    const isHighlighted = isActive && index === highlightedIndex;
    const isSelected = config.isSelected(option, index);
    const indicator = config.renderIndicator({ isSelected, isHighlighted });
    styleCtx.isHighlighted = isHighlighted;
    styleCtx.isSelected = isSelected;
    const item = styleOption(`${indicator} ${getOptionLabel(option)}`, option, styleCtx);
    items[index] = item;
    widths[index] = measureText(item);
  }
  const lines = wrapItems(widths, itemSpacing, containerWidth);
  const spacer = getSpaces(itemSpacing);

  return output +
    lines.map(line => line.map(index => items[index]).join(spacer)).join('\n') +
    renderHint(isActive, hint, config.defaultHint);
}

function renderHint(isActive, hint, defaultHint) {
  const text = isActive ? resolveHintText(hint, defaultHint) : '';
  return text ? '\n' + chalk.dim(text) : '';
}
