import { describe, expect, test } from 'bun:test';
import { useComponentTheme } from '../../src/composables/useComponentTheme.js';
import { useParentWidth } from '../../src/composables/useParentSize.js';
import { VUETTY_THEME_KEY, VUETTY_WIDTH_CONTEXT_KEY } from '../../src/core/vuettyKeys.js';
import { mountComposable } from '../helpers/test-utils.js';

describe('useComponentTheme', () => {
  const theme = { components: { list: { color: 'red', bg: 'blue' } } };
  const resolve = (props, provided = theme) =>
    mountComposable(() => useComponentTheme('list', props), { [VUETTY_THEME_KEY]: provided }).result;

  test('themed: prop, then theme, then fallback', () => {
    expect(resolve({ color: 'green' }).themed('color', 'white')).toBe('green');
    for (const color of [undefined, null, '']) {
      expect(resolve({ color }).themed('color', 'white')).toBe('red');
    }
    expect(resolve({}).themed('other', 'white')).toBe('white');
    expect(resolve({}, null).themed('color', 'white')).toBe('white');
  });

  test('themedOrNone: an explicit null opts out of the theme', () => {
    expect(resolve({ bg: null }).themedOrNone('bg', 'white')).toBeNull();
    expect(resolve({}).themedOrNone('bg', 'white')).toBe('blue');
    expect(resolve({}).themedOrNone('other', 'white')).toBe('white');
  });
});

describe('useParentWidth', () => {
  const read = (fallback, provides) => mountComposable(() => useParentWidth(fallback), provides).result();

  test('reads the closest container, or falls back outside of any', () => {
    expect(read(() => 80, { [VUETTY_WIDTH_CONTEXT_KEY]: () => 30 })).toBe(30);
    expect(read(() => 80, { [VUETTY_WIDTH_CONTEXT_KEY]: 0 })).toBe(0);
    // A container of unknown width is still a container
    expect(read(() => 80, { [VUETTY_WIDTH_CONTEXT_KEY]: () => null })).toBeNull();
    expect(read(() => 80)).toBe(80);
    expect(read()).toBeNull();
  });
});
