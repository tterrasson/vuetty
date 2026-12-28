/**
 * Tests for the effect registry
 */

import { afterEach, describe, expect, test } from 'bun:test';
import { effectRegistry } from '../../src/effects/index.js';

afterEach(() => {
  effectRegistry.unregister('custom');
});

describe('effectRegistry', () => {
  test('importing the effects registers the built-in ones', () => {
    expect(effectRegistry.getAll()).toEqual(expect.arrayContaining(['rainbow', 'pulse', 'wave', 'shimmer']));
    expect(effectRegistry.get('rainbow')).toMatchObject({ animated: true, fn: expect.any(Function) });
  });

  test('an effect is static with a 100ms interval by default', () => {
    const fn = (text) => text;
    effectRegistry.register('custom', fn);

    expect(effectRegistry.get('custom')).toEqual({ fn, animated: false, defaultInterval: 100 });
  });

  test('registering again replaces the effect', () => {
    effectRegistry.register('custom', () => 'first');
    effectRegistry.register('custom', () => 'second', { animated: true, defaultInterval: 40 });

    expect(effectRegistry.get('custom').fn()).toBe('second');
    expect(effectRegistry.get('custom')).toMatchObject({ animated: true, defaultInterval: 40 });
    expect(effectRegistry.getAll().filter(name => name === 'custom')).toHaveLength(1);
  });

  test('an unregistered effect is gone', () => {
    effectRegistry.register('custom', () => '');
    effectRegistry.unregister('custom');

    expect(effectRegistry.has('custom')).toBe(false);
    expect(effectRegistry.get('custom')).toBeNull();
  });
});
