import { describe, expect, test } from 'bun:test';
import { nextGrapheme, previousGrapheme, snapToGrapheme } from '../../src/utils/graphemes.js';

describe('graphemes', () => {
  test('navigates plain ASCII and clamps out-of-bounds indices', () => {
    expect(nextGrapheme('abc', 0)).toBe(1);
    expect(nextGrapheme('abc', -5)).toBe(1);
    expect(nextGrapheme('abc', 3)).toBe(3);
    expect(nextGrapheme('', -1)).toBe(0);

    expect(previousGrapheme('abc', 3)).toBe(2);
    expect(previousGrapheme('abc', 10)).toBe(2);
    expect(previousGrapheme('abc', 0)).toBe(0);

    expect(snapToGrapheme('abc', -1)).toBe(0);
    expect(snapToGrapheme('abc', 2)).toBe(2);
    expect(snapToGrapheme('abc', 10)).toBe(3);
  });

  test('keeps CRLF together as one grapheme cluster', () => {
    expect(nextGrapheme('a\r\nb', 1)).toBe(3);
    expect(previousGrapheme('a\r\nb', 3)).toBe(1);
    expect(snapToGrapheme('a\r\nb', 2)).toBe(1);
  });

  test('keeps combining marks, emoji and ZWJ sequences intact', () => {
    const accented = 'e\u0301x';
    expect(nextGrapheme(accented, 0)).toBe(2);
    expect(previousGrapheme(accented, 2)).toBe(0);
    expect(snapToGrapheme(accented, 1)).toBe(0);

    const family = '👨‍👩‍👧‍👦!';
    expect(nextGrapheme(family, 0)).toBe(family.length - 1);
    expect(previousGrapheme(family, family.length - 1)).toBe(0);
    expect(snapToGrapheme(family, 3)).toBe(0);
  });

  test('keeps Prepend + ASCII together', () => {
    const prepend = '\u06001x';
    expect(nextGrapheme(prepend, 0)).toBe(2);
    expect(previousGrapheme(prepend, 2)).toBe(0);
    expect(snapToGrapheme(prepend, 1)).toBe(0);
  });
});
