/**
 * Edge-case regression tests for renderUtils (utils scope)
 */

import { test, expect, describe } from 'bun:test';
import {
  wrapText,
  truncateWithAnsi,
  padLineToWidth,
  padLabelToWidth,
  countLines,
  getScrollRange,
  getSpaces,
  stripAnsi,
  measureText,
  applyStyles,
  extractTextContent
} from '../../src/utils/renderUtils.js';

describe('wrapText edge cases', () => {
  test('terminates when a wide char (CJK) exceeds maxWidth=1', () => {
    // Pre-fix this looped forever: char width 2 > maxWidth 1 made no progress
    const result = wrapText('日本語', 1);
    expect(typeof result).toBe('string');
    const lines = result.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('日');
    expect(lines[1]).toBe('本');
    expect(lines[2]).toBe('語');
  });

  test('terminates when a wide char follows regular chars with maxWidth=1', () => {
    const result = wrapText('ab日', 1);
    const lines = result.split('\n');
    expect(stripAnsi(result)).toBe('a\nb\n日');
  });

  test('wraps wide chars that exactly fill the line', () => {
    // '日' has width 2: one char fills a maxWidth=2 line completely
    const result = wrapText('日本語', 2);
    expect(result.split('\n')).toEqual(['日', '本', '語']);
  });

  test('handles emoji (width 2) with maxWidth=1', () => {
    const result = wrapText('a🎉b', 1);
    const lines = result.split('\n');
    // The emoji cannot be split, so it is emitted alone on an overwide line
    expect(lines).toEqual(['a', '🎉', 'b']);
    expect(measureText(lines[0])).toBeLessThanOrEqual(1);
    expect(measureText(lines[2])).toBeLessThanOrEqual(1);
  });

  test('wraps emoji by visual width, not code units', () => {
    // Pre-fix: emoji were measured as 2 zero-width code units and never wrapped
    const result = wrapText('🎉🎉🎉', 2);
    expect(result.split('\n')).toEqual(['🎉', '🎉', '🎉']);
    for (const line of result.split('\n')) {
      expect(measureText(line)).toBeLessThanOrEqual(2);
    }
  });

  test('terminates on styled text with small maxWidth (no exponential style growth)', () => {
    // Pre-fix: carried styles were re-tracked on every chunk, doubling the
    // ANSI prefix each iteration -> exponential string growth / hang.
    const styled = '\x1b[31m\x1b[1mstyled text that keeps going and going\x1b[22m\x1b[39m';
    for (const maxWidth of [1, 2, 3, 5]) {
      const result = wrapText(styled, maxWidth);
      const lines = result.split('\n');
      // Every line fits; space-only styled lines keep their (zero-width-trimmed) content
      for (const line of lines) {
        expect(measureText(line)).toBeLessThanOrEqual(maxWidth);
      }
      // The visible characters match the plain-text wrap (ignoring blank lines,
      // which styled space-only chunks render as " " instead of trimming to "")
      const plain = wrapText(stripAnsi(styled), maxWidth);
      const visible = (s) => s.split('\n').map((l) => l.trim()).filter((l) => l !== '');
      expect(visible(stripAnsi(result))).toEqual(visible(plain));
    }
  });

  test('terminates on styled text when a wide char stops progress (maxWidth=1)', () => {
    // Pre-fix: a chunk that consumed only ANSI escapes and stopped on a
    // too-wide char made no progress; re-prepending styles looped forever.
    const styled = '\x1b[35m好世界\x1b[39m';
    const result = wrapText(styled, 1);
    // The trailing newline comes from the closing escape emitted as its own chunk
    expect(stripAnsi(result)).toBe('好\n世\n界\n');
    for (const line of result.split('\n').filter((l) => stripAnsi(l) !== '')) {
      expect(measureText(line)).toBe(2); // force-emitted overwide char
    }
  });

  test('does not duplicate carried ANSI styles across wrapped lines', () => {
    const styled = '\x1b[31m\x1b[1mstyled words that wrap onto several lines here\x1b[0m';
    const result = wrapText(styled, 12);
    const lines = result.split('\n');
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines.slice(1)) {
      // The carried prefix must contain each escape at most once
      expect(line).not.toContain('\x1b[31m\x1b[1m\x1b[31m');
      expect(line).not.toContain('\x1b[1m\x1b[31m\x1b[1m');
    }
  });
});

describe('truncateWithAnsi edge cases', () => {
  test('returns empty string for zero/negative maxWidth', () => {
    expect(truncateWithAnsi('hello', 0)).toBe('');
    expect(truncateWithAnsi('hello', -3)).toBe('');
  });

  test('handles wide chars wider than maxWidth without hanging', () => {
    const result = truncateWithAnsi('日', 1);
    expect(result).toBe(''); // char does not fit
  });

  test('truncates emoji at width boundary (surrogate pair kept intact)', () => {
    // Pre-fix: emoji were two zero-width code units, so 'c' leaked past the boundary
    const result = truncateWithAnsi('ab🎉cd', 3);
    expect(stripAnsi(result)).toBe('ab');
    expect(measureText(result)).toBeLessThanOrEqual(3);

    const exact = truncateWithAnsi('ab🎉cd', 4);
    expect(stripAnsi(exact)).toBe('ab🎉');
    expect(measureText(exact)).toBe(4);
  });

  test('emits reset when truncating inside active style', () => {
    const styled = '\x1b[31mred text that is long\x1b[0m';
    const result = truncateWithAnsi(styled, 4);
    expect(stripAnsi(result)).toBe('red ');
    expect(result.endsWith('\x1b[0m')).toBe(true);
  });
});

describe('padLineToWidth edge cases', () => {
  test('returns line unchanged when already at or beyond target width', () => {
    expect(padLineToWidth('abc', 3)).toBe('abc');
    expect(padLineToWidth('abcdef', 3)).toBe('abcdef');
  });

  test('handles non-string-safe empty line', () => {
    expect(padLineToWidth('', 3)).toBe('   ');
  });

  test('wide chars pad by visual width, not code units', () => {
    // '日' has visual width 2, so only 1 space of padding is needed
    expect(padLineToWidth('日', 3)).toBe('日 ');
  });
});

describe('getSpaces edge cases', () => {
  test('returns empty string for zero/negative counts', () => {
    expect(getSpaces(0)).toBe('');
    expect(getSpaces(-5)).toBe('');
  });

  test('falls back to repeat for counts beyond the cache', () => {
    expect(getSpaces(500)).toBe(' '.repeat(500));
  });
});

describe('applyStyles edge cases', () => {
  test('combines multiple styles with hex colors', () => {
    const out = applyStyles('hi', { bold: true, italic: true, color: '#ff0000', bg: '#0000ff' });
    expect(out).not.toBe('hi');
    expect(stripAnsi(out)).toBe('hi');
    expect(out).toContain('\x1b[1m'); // bold opener
  });

  test('ignores invalid colors without breaking other styles', () => {
    const out = applyStyles('hi', { bold: true, color: 'notacolor', bg: 'alsonot' });
    expect(stripAnsi(out)).toBe('hi');
    expect(out).toContain('\x1b[1m');
  });

  test('returns input unchanged with falsy/absent style props', () => {
    expect(applyStyles('hi', {})).toBe('hi');
    expect(applyStyles('hi', { bold: false, color: null, bg: undefined })).toBe('hi');
  });

  test('repeated calls with identical props produce identical output (chain reuse)', () => {
    const props = { bold: true, color: 'rgb(10,20,30)', bg: '#101010' };
    expect(applyStyles('x', props)).toBe(applyStyles('x', props));
    expect(applyStyles('y', props)).toBe(applyStyles('y', props));
  });
});

describe('extractTextContent edge cases', () => {
  test('handles null/empty nodes', () => {
    expect(extractTextContent(null)).toBe('');
    expect(extractTextContent({})).toBe('');
    expect(extractTextContent({ children: [] })).toBe('');
  });

  test('extracts from mixed children types', () => {
    const node = {
      children: [
        'raw ',
        { type: 'text', text: 'text ' },
        { props: { text: 'prop' } },
        { type: 'box', children: [{ type: 'text', text: 'deep' }] }
      ]
    };
    expect(extractTextContent(node)).toBe('raw text propdeep');
  });
});

describe('padLabelToWidth', () => {
  test('pads ASCII label with spaces', () => {
    const result = padLabelToWidth('abc', 6);
    expect(result).toBe('abc   ');
    expect(measureText(result)).toBe(6);
  });

  test('truncates ASCII label that is too long', () => {
    const result = padLabelToWidth('abcdef', 3);
    expect(result).toBe('abc');
    expect(measureText(result)).toBe(3);
  });

  test('pads CJK label by display width, not code units', () => {
    const result = padLabelToWidth('日本語', 8);
    expect(measureText(result)).toBe(8);
    expect(result.startsWith('日本語')).toBe(true);
  });

  test('truncates CJK label without splitting characters', () => {
    const result = padLabelToWidth('日本語', 4);
    expect(measureText(result)).toBe(4);
    expect(result).toBe('日本');
  });

  test('truncates emoji without splitting surrogate pairs', () => {
    const result = padLabelToWidth('😀😀😀', 4);
    expect(measureText(result)).toBe(4);
    expect(result).not.toContain('\uFFFD');
    expect(result).toBe('😀😀');
  });

  test('returns empty string for non-positive width', () => {
    expect(padLabelToWidth('abc', 0)).toBe('');
    expect(padLabelToWidth('abc', -2)).toBe('');
  });

  test('handles empty label', () => {
    const result = padLabelToWidth('', 4);
    expect(result).toBe('    ');
  });

  test('preserves ANSI codes when truncating and adds reset', () => {
    const styled = '\x1b[31mabcdef\x1b[0m';
    const result = padLabelToWidth(styled, 3);
    expect(stripAnsi(result)).toBe('abc');
    expect(result).toContain('\x1b[31m');
    expect(result.endsWith('\x1b[0m')).toBe(true);
  });
});

describe('countLines', () => {
  test('counts lines in rendered output', () => {
    expect(countLines('')).toBe(0);
    expect(countLines(null)).toBe(0);
    expect(countLines('single')).toBe(1);
    expect(countLines('a\nb')).toBe(2);
    expect(countLines('a\nb\nc\n')).toBe(4);
  });
});

describe('getScrollRange', () => {
  test('describes the visible lines and the progress', () => {
    expect(getScrollRange(0, 5, 20)).toEqual({ start: 1, end: 5, percent: 0 });
    expect(getScrollRange(15, 5, 20)).toEqual({ start: 16, end: 20, percent: 100 });
  });

  test('handles a content shorter than the viewport', () => {
    expect(getScrollRange(0, 10, 3)).toEqual({ start: 1, end: 3, percent: 0 });
  });
});
