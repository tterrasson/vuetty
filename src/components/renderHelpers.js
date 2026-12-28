// src/components/renderHelpers.js
// Shared helpers for component render functions (kept free of component state)
import { measureText, getScrollRange } from '@utils/renderUtils.js';

/**
 * Largest display width across a list of items, computed with a plain loop
 * (avoids temp arrays and Math.max spread on hot render paths).
 *
 * @param {Array} items - Items to measure
 * @param {Function} getLabel - Returns the label for an item
 * @param {number} [minimum=0] - Lower bound for the result
 * @returns {number} Maximum display width (at least `minimum`)
 */
export function maxDisplayWidthOf(items, getLabel, minimum = 0) {
  let max = minimum;
  for (let i = 0; i < items.length; i++) {
    const width = measureText(getLabel(items[i]));
    if (width > max) max = width;
  }
  return max;
}

/**
 * Resolve the hint text to display from a `hint` prop.
 *
 * @param {string|boolean} hint - Hint prop: 'default' | false | custom string
 * @param {string} defaultText - Text shown when hint === 'default'
 * @returns {string} Hint text, or '' when no hint should be shown
 */
export function resolveHintText(hint, defaultText) {
  if (hint === false || hint === null || hint === undefined) return '';
  if (hint === 'default') return defaultText;
  return hint !== '' ? hint : '';
}

/**
 * Render the bordered "No options" / "No data" placeholder box.
 *
 * @param {Function} borderStyle - Chalk chain used to style the border
 * @param {string} [message='No options'] - Message shown inside the box
 * @param {number} [width=20] - Inner width of the box
 * @returns {string} Rendered box (3 lines, newline-terminated)
 */
export function renderNoDataBox(borderStyle, message = 'No options', width = 20) {
  return borderStyle('┌' + '─'.repeat(width + 2) + '┐') + '\n' +
    borderStyle('│') + ` ${message}`.padEnd(width + 2, ' ') + borderStyle('│') + '\n' +
    borderStyle('└' + '─'.repeat(width + 2) + '┘') + '\n';
}

/**
 * Format the "[X% - showing A-B of N]" scroll indicator.
 *
 * @param {number} scrollOffset - Current scroll offset
 * @param {number} visibleCount - Number of visible rows (viewport height)
 * @param {number} total - Total number of items
 * @param {string} [unit=''] - Optional unit label appended after the total (e.g. 'rows')
 * @returns {string} Formatted indicator text
 */
export function formatScrollIndicator(scrollOffset, visibleCount, total, unit = '') {
  const { start, end, percent } = getScrollRange(scrollOffset, visibleCount, total);
  const unitSuffix = unit ? ` ${unit}` : '';
  return `[${percent}% - showing ${start}-${end} of ${total}${unitSuffix}]`;
}
