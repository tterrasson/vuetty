import { describe, expect, test } from 'bun:test';
import { isPercentage, resolveDimension } from '../../src/utils/dimensions.js';

describe('resolveDimension', () => {
  test.each([
    [30, 80, 30],
    [0, 80, 0],
    ['30', 80, 30],
    ['50%', 81, 40],
    ['50%', undefined, undefined],
    ['50%', Infinity, undefined],
    ['auto', 80, undefined],
    ['%', 80, undefined],
    ['abc%', 80, undefined],
    ['50abc%', 80, undefined],
    [NaN, 80, undefined],
    [null, 80, undefined],
    [undefined, 80, undefined]
  ])('%p in %p is %p', (value, container, expected) => {
    expect(resolveDimension(value, container)).toBe(expected);
  });

  test('isPercentage rejects malformed percentage strings', () => {
    expect(isPercentage('50%')).toBe(true);
    expect(isPercentage('12.5%')).toBe(true);
    expect(isPercentage('%')).toBe(false);
    expect(isPercentage('abc%')).toBe(false);
    expect(isPercentage('50px%')).toBe(false);
  });
});
