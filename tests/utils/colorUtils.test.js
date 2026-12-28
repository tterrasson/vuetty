/**
 * Tests for the color utilities
 */

import { describe, expect, test } from 'bun:test';
import chalk from 'chalk';
import {
  RAINBOW_PALETTE,
  adjustBrightness,
  colorToAnsiBg,
  colorToOSC11,
  getAnsiBgCode,
  getAnsiFgCode,
  getChalkBgChain,
  getChalkColor,
  getChalkColorChain,
  getRgbStyle,
  hslToRgb,
  interpolateColor,
  interpolateRgbColors,
  normalizeColorForCache,
  parseColor,
  preserveBackground,
  rgbToHex,
  rgbToHsl
} from '../../src/utils/colorUtils.js';

// The same color in every supported format
const ORANGE = ['#ff8800', '#F80', 'rgb(255, 136, 0)', 'RGB(255,136,0)'];

describe('Every color format', () => {
  test.each(ORANGE)('%s', (color) => {
    expect(parseColor(color)).toEqual({ r: 255, g: 136, b: 0 });
    expect(getAnsiFgCode(color)).toBe('\x1b[38;2;255;136;0m');
    expect(getAnsiBgCode(color)).toBe('\x1b[48;2;255;136;0m');
    expect(colorToAnsiBg(color)).toBe('\x1b[48;2;255;136;0m');
    expect(colorToOSC11(color)).toBe('rgb:ffff/8888/0000');
    expect(getChalkColor(color)('x')).toBe('\x1b[38;2;255;136;0mx\x1b[39m');
    expect(getChalkColorChain(color)('x')).toBe('\x1b[38;2;255;136;0mx\x1b[39m');
    expect(getChalkBgChain(color)('x')).toBe('\x1b[48;2;255;136;0mx\x1b[49m');
  });

  test('named colors: palette foregrounds, but backgrounds the terminal cannot remap', () => {
    expect(getAnsiFgCode('brightRed')).toBe('\x1b[91m');
    expect(getAnsiBgCode('brightRed')).toBe('\x1b[48;2;241;76;76m');
    expect(colorToOSC11('black')).toBe('rgb:0000/0000/0000');
    expect(getAnsiBgCode('grey')).toBe(getAnsiBgCode('gray'));
  });
});

describe('Chalk styles', () => {
  test('chains extend the given style', () => {
    expect(getChalkColorChain('red', chalk.bold)('x')).toBe(chalk.bold.red('x'));
    expect(getChalkColorChain('#010203', chalk.bold)('x')).toBe(chalk.bold.rgb(1, 2, 3)('x'));
    expect(getChalkBgChain('blue', chalk.red)('x')).toBe(chalk.red.bgBlue('x'));
  });

  test('chains are null for a missing or invalid color', () => {
    for (const color of [null, '', 'nope', '#12', 'rgb(256, 0, 0)']) {
      expect(getChalkColorChain(color)).toBeNull();
      expect(getChalkBgChain(color)).toBeNull();
    }
  });

  test('getChalkColor falls back to white', () => {
    expect(getChalkColor(null)('x')).toBe(chalk.white('x'));
    expect(getChalkColor('nope')('x')).toBe(chalk.white('x'));
  });

  test('getChalkColor reuses the style of equivalent colors', () => {
    expect(getChalkColor('#ABCDEF')).toBe(getChalkColor('#abcdef'));
    expect(getChalkColor('rgb(9, 8, 7)')).toBe(getChalkColor('rgb(9,8,7)'));
  });

  test('getRgbStyle follows the chalk level', () => {
    expect(getRgbStyle(1, 2, 3)).toEqual({ open: '\x1b[38;2;1;2;3m', close: '\x1b[39m' });

    const { level } = chalk;
    try {
      chalk.level = 0;
      expect(getRgbStyle(1, 2, 3)).toEqual({ open: '', close: '' });
    } finally {
      chalk.level = level;
    }
  });
});

test('normalizeColorForCache unifies the spellings of a color', () => {
  expect(normalizeColorForCache('#ABC')).toBe('#abc');
  expect(normalizeColorForCache('rgb( 1, 2,  3 )')).toBe('rgb(1,2,3)');
  expect(normalizeColorForCache('brightRed')).toBe('brightRed');
  expect(normalizeColorForCache(null)).toBe('');
  expect(normalizeColorForCache(12)).toBe('');
});

test('preserveBackground sets the background again after each reset', () => {
  const bg = '\x1b[44m';

  expect(preserveBackground('a\x1b[0mb\x1b[0m', bg)).toBe(`a\x1b[0m${bg}b\x1b[0m${bg}`);
  expect(preserveBackground('a\x1b[39mb', bg)).toBe('a\x1b[39mb');
  expect(preserveBackground('a\x1b[0m', null)).toBe('a\x1b[0m');
  expect(preserveBackground('', bg)).toBe('');
});

describe('Conversions', () => {
  // [rgb, hsl]
  const PAIRS = [
    [[255, 0, 0], [0, 1, 0.5]],
    [[0, 255, 0], [1 / 3, 1, 0.5]],
    [[0, 0, 255], [2 / 3, 1, 0.5]],
    [[255, 0, 255], [5 / 6, 1, 0.5]],
    [[255, 255, 255], [0, 0, 1]],
    [[0, 0, 0], [0, 0, 0]]
  ];

  test.each(PAIRS)('rgb %p <-> hsl %p', ([r, g, b], [hue, saturation, lightness]) => {
    const hsl = rgbToHsl(r, g, b);

    expect(hsl.h).toBeCloseTo(hue);
    expect(hsl.s).toBeCloseTo(saturation);
    expect(hsl.l).toBeCloseTo(lightness);
    expect(hslToRgb(hue, saturation, lightness)).toEqual({ r, g, b });
  });

  test('any color survives a round trip', () => {
    for (const [r, g, b] of [[18, 52, 86], [200, 180, 190], [250, 128, 114], [1, 2, 3]]) {
      const { h, s, l } = rgbToHsl(r, g, b);
      expect(hslToRgb(h, s, l)).toEqual({ r, g, b });
    }
  });

  test('rgbToHex pads each component', () => {
    expect(rgbToHex(1, 171, 0)).toBe('#01ab00');
  });
});

describe('Interpolation', () => {
  const red = { r: 255, g: 0, b: 0 };
  const blue = { r: 0, g: 0, b: 255 };

  test('interpolateRgbColors mixes each component', () => {
    expect(interpolateRgbColors(red, blue, 0)).toEqual(red);
    expect(interpolateRgbColors(red, blue, 0.5)).toEqual({ r: 128, g: 0, b: 128 });
    expect(interpolateRgbColors(red, blue, 1)).toEqual(blue);
  });

  test('interpolateColor goes through every color', () => {
    const colors = ['#ff0000', '#00ff00', '#0000ff'];

    expect([0, 0.25, 0.5, 1].map(ratio => interpolateColor(colors, ratio)))
      .toEqual(['#ff0000', '#808000', '#00ff00', '#0000ff']);
  });

  test('interpolateColor with a single color', () => {
    expect(interpolateColor(['rgb(1, 2, 3)'], 0.7)).toBe('#010203');
    expect(interpolateColor(['nope'], 0.7)).toBe('#FFFFFF');
  });

  test('hsv goes through the hues, by the shortest path', () => {
    expect(interpolateColor(['#ff0000', '#00ff00'], 0.5, 'hsv')).toBe('#ffff00');
    // Red to magenta: through the end of the hue circle, not through green
    expect(interpolateColor(['#ff0000', '#ff00ff'], 0.4, 'hsv')).toBe('#ff0066');
    expect(interpolateColor(['#ff00ff', '#ff0000'], 0.6, 'hsv')).toBe('#ff0066');
  });
});

test('adjustBrightness scales and clamps', () => {
  const color = { r: 100, g: 200, b: 0 };

  expect(adjustBrightness(color, 1)).toEqual(color);
  expect(adjustBrightness(color, 0.5)).toEqual({ r: 50, g: 100, b: 0 });
  expect(adjustBrightness(color, 2)).toEqual({ r: 200, g: 255, b: 0 });
  expect(adjustBrightness(color, -1)).toEqual({ r: 0, g: 0, b: 0 });
});

test('RAINBOW_PALETTE has one color per degree of hue', () => {
  expect(RAINBOW_PALETTE).toHaveLength(360);
  expect([0, 120, 240].map(hue => RAINBOW_PALETTE[hue])).toEqual([
    { r: 255, g: 0, b: 0 }, { r: 0, g: 255, b: 0 }, { r: 0, g: 0, b: 255 }
  ]);
});
