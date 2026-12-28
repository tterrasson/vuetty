// src/utils/graphemes.js
/**
 * Cursor-safe text positions: indexes are UTF-16 offsets that never fall inside
 * a user-perceived character (surrogate pair, combining marks, ZWJ emoji).
 */

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

const isAscii = (code) => code < 0x80;

/** Index following the character that starts at `index` */
export function nextGrapheme(text, index) {
  if (index < 0) index = 0;
  if (index >= text.length) return text.length;
  const code = text.charCodeAt(index);
  const next = text.charCodeAt(index + 1);
  if (isAscii(code) && !(next >= 0x80) && !(code === 0x0d && next === 0x0a)) {
    return index + 1;
  }

  const { index: start, segment } = segmenter.segment(text).containing(index);
  return start + segment.length;
}

/** Index of the character that ends at `index` */
export function previousGrapheme(text, index) {
  if (index <= 0) return 0;
  if (index > text.length) index = text.length;
  const prev = text.charCodeAt(index - 1);
  const beforePrev = index >= 2 ? text.charCodeAt(index - 2) : -1;
  if (isAscii(prev) && beforePrev < 0x80 && !(beforePrev === 0x0d && prev === 0x0a)) {
    return index - 1;
  }
  return segmenter.segment(text).containing(index - 1).index;
}

/** Closest character boundary at or before `index` */
export function snapToGrapheme(text, index) {
  if (index <= 0) return 0;
  if (index >= text.length) return text.length;
  const code = text.charCodeAt(index);
  const prev = text.charCodeAt(index - 1);
  if (isAscii(code) && isAscii(prev) && !(prev === 0x0d && code === 0x0a)) {
    return index;
  }
  return segmenter.segment(text).containing(index).index;
}

/** Iterate over the characters of a text: { segment, index } */
export function graphemes(text) {
  return segmenter.segment(text);
}
