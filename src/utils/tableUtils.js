// src/utils/tableUtils.js
// Drawing of text tables
import { getSpaces, measureText, padLabelToWidth, truncateWithAnsi } from './renderUtils.js';

const RULE_JOINTS = {
  top: ['┌', '┬', '┐'],
  middle: ['├', '┼', '┤'],
  bottom: ['└', '┴', '┘']
};

/**
 * Horizontal rule of a table
 * @param {number[]} colWidths - Width of each column, padding included
 * @param {'top'|'middle'|'bottom'} position
 * @returns {string}
 */
export function renderTableRule(colWidths, position) {
  const [left, joint, right] = RULE_JOINTS[position];
  return left + colWidths.map(width => '─'.repeat(Math.max(0, width))).join(joint) + right;
}

/**
 * Fit a value to its column: padded, or truncated with an ellipsis
 * @param {*} value - Falsy values are left blank
 * @param {number} colWidth - Width of the column, including one space on each side
 * @returns {string}
 */
export function formatTableCell(value, colWidth) {
  if (colWidth <= 0) return '';
  if (colWidth < 2) return getSpaces(colWidth);

  const text = String(value || '');
  const width = colWidth - 2;
  const textWidth = measureText(text);
  if (textWidth <= width) {
    return ` ${text}${getSpaces(width - textWidth)} `;
  }
  const fitted = width > 0 ? truncateWithAnsi(text, width - 1) + '…' : '';
  return ` ${padLabelToWidth(fitted, width)} `;
}
