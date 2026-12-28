import { afterEach, describe, expect, mock, test } from 'bun:test';
import { cacheRegistry } from '../../src/infra/cacheRegistry.js';
import { getChalkColor } from '../../src/utils/colorUtils.js';
import { Vuetty } from '../../src/index.js';

describe('cacheRegistry', () => {
  afterEach(() => {
    cacheRegistry.caches.delete('test');
  });

  test('clears and reports registered caches through the Vuetty instance', () => {
    const clear = mock(() => {});
    cacheRegistry.register({ name: 'test', clear, stats: () => ({ size: 3 }) });

    const stats = new Vuetty().clearAllCaches();

    expect(clear).toHaveBeenCalledTimes(1);
    expect(stats.caches.test).toEqual({ size: 3 });
  });

  test('a failing cache does not hide the statistics of the others', () => {
    cacheRegistry.register({ name: 'test', clear: () => {}, stats: () => { throw new Error('broken'); } });

    const stats = cacheRegistry.getStats();

    expect(stats.test).toEqual({ error: 'broken' });
    expect(stats.lineCache).toHaveProperty('truncateCacheSize');
  });

  test('every module-level cache is registered', () => {
    expect([...cacheRegistry.caches.keys()].sort()).toEqual([
      'bigText', 'bigTextHeight', 'box', 'codeDiff', 'colors', 'effects', 'gradient', 'image',
      'lineCache', 'markdownStyles', 'markdownTokens', 'textMeasurement', 'textStyles'
    ]);
  });

  test('clearAll really empties the caches', () => {
    getChalkColor('red');
    expect(cacheRegistry.getStats().colors.chalkColors).toBeGreaterThan(0);

    cacheRegistry.clearAll();

    expect(cacheRegistry.getStats().colors.chalkColors).toBe(0);
  });
});
