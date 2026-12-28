/**
 * Edge-case regression tests for hashUtils (utils scope)
 */

import { test, expect, describe } from 'bun:test';
import { hashString, createCacheKey } from '../../src/utils/hashUtils.js';

describe('hashString edge cases', () => {
  test('returns 0 for empty/null/undefined input', () => {
    expect(hashString('')).toBe(0);
    expect(hashString(null)).toBe(0);
    expect(hashString(undefined)).toBe(0);
  });

  test('produces stable unsigned 32-bit hashes', () => {
    const h = hashString('hello world');
    expect(h).toBe(hashString('hello world'));
    expect(Number.isInteger(h)).toBe(true);
    expect(h).toBeGreaterThanOrEqual(0);
    expect(h).toBeLessThanOrEqual(0xFFFFFFFF);
  });

  test('different strings usually produce different hashes', () => {
    const hashes = new Set(
      ['a', 'b', 'ab', 'ba', 'hello', 'world', 'x'.repeat(100)].map(s => hashString(s))
    );
    expect(hashes.size).toBe(7);
  });

  test('respects maxLen truncation', () => {
    const long = 'abcdefghijklmnopqrstuvwxyz';
    expect(hashString(long, 3)).toBe(hashString('abc'));
  });
});

describe('createCacheKey edge cases', () => {
  test('handles null/undefined width as "auto"', () => {
    expect(createCacheKey('text', null)).toBe(createCacheKey('text', undefined));
    expect(createCacheKey('text', null)).toMatch(/^\d+:auto$/);
  });

  test('different widths produce different keys', () => {
    expect(createCacheKey('text', 10)).not.toBe(createCacheKey('text', 20));
  });

  test('empty content still produces a valid key', () => {
    expect(createCacheKey('', 5)).toBe('0:5');
  });
});
