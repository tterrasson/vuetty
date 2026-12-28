import { describe, expect, test } from 'bun:test';
import { formatTableCell, renderTableRule } from '../../src/utils/tableUtils.js';
import { measureText } from '../../src/utils/renderUtils.js';

describe('tableUtils', () => {
  test('draws the rules of a table', () => {
    expect(renderTableRule([2, 3], 'top')).toBe('┌──┬───┐');
    expect(renderTableRule([2, 3], 'middle')).toBe('├──┼───┤');
    expect(renderTableRule([2], 'bottom')).toBe('└──┘');
  });

  test('pads or truncates a cell to its column', () => {
    expect(formatTableCell('ab', 6)).toBe(' ab   ');
    expect(formatTableCell('abcdef', 6)).toBe(' abc… ');
    expect(formatTableCell(null, 4)).toBe('    ');
    expect(formatTableCell(12, 4)).toBe(' 12 ');
  });

  test('keeps the column width with wide characters', () => {
    expect(measureText(formatTableCell('日本語', 6))).toBe(6);
  });
});
