/**
 * Tests for theme creation
 */

import { describe, expect, test } from 'bun:test';
import { createTheme, DEFAULT_THEME, resolveThemeColor } from '../../src/core/theme.js';

describe('createTheme', () => {
  for (const [name, input] of [
    ['no argument', undefined],
    ['null', null],
    ['an empty theme', {}],
    ['a partial theme', { components: { box: { color: 'red' } } }]
  ]) {
    test(`shares nothing with the defaults when given ${name}`, () => {
      const before = structuredClone(DEFAULT_THEME);
      const theme = createTheme(input);

      theme.components.button.variants.primary.bg = 'mutated';
      theme.components.box.color = 'mutated';

      expect(DEFAULT_THEME).toEqual(before);
    });
  }

  test('merges user values over the defaults without keeping references to them', () => {
    const user = { primary: 'cyan', components: { box: { color: 'red' }, custom: { palette: ['a'] } } };
    const theme = createTheme(user);

    expect(theme.primary).toBe('cyan');
    expect(theme.components.box).toEqual({ ...DEFAULT_THEME.components.box, color: 'red' });
    expect(theme.components.tabs).toEqual(DEFAULT_THEME.components.tabs);

    theme.components.custom.palette.push('b');
    expect(user.components.custom.palette).toEqual(['a']);
  });
});

test('createTheme: null and undefined keep the default', () => {
  const theme = createTheme({ primary: null, components: { box: { color: undefined }, tabs: null } });

  expect(theme).toEqual(createTheme());
});

describe('resolveThemeColor', () => {
  const theme = createTheme({ primary: 'cyan' });

  test('follows a dotted path', () => {
    expect(resolveThemeColor(theme, 'primary')).toBe('cyan');
    expect(resolveThemeColor(theme, 'components.button.variants.danger.bg'))
      .toBe(DEFAULT_THEME.components.button.variants.danger.bg);
  });

  test('returns null for anything but a color', () => {
    for (const path of ['nope', 'components.nope.color', 'primary.color', 'components.box', 'components.box.bg', '', null]) {
      expect(resolveThemeColor(theme, path)).toBeNull();
    }
    expect(resolveThemeColor(null, 'primary')).toBeNull();
  });
});
