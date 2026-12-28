/**
 * The `cache` option is read after every cache was created (modules load first):
 * it must still apply to all of them.
 */

import { afterEach, describe, expect, test } from 'bun:test';
import { Markdown, Vuetty } from '../../src/index.js';
import { getBigTextCacheStats, clearBigTextCache, renderBigText } from '../../src/components/BigText.js';
import { getMarkdownCacheStats, clearMarkdownCaches } from '../../src/components/Markdown.js';
import { resetCacheConfig } from '../../src/infra/cacheConfig.js';
import { cacheRegistry } from '../../src/infra/cacheRegistry.js';
import { measureText } from '../../src/utils/renderUtils.js';
import { runSetup } from '../helpers/test-utils.js';

describe('cache option', () => {
  afterEach(() => {
    resetCacheConfig();
    cacheRegistry.clearAll();
  });

  test('sizes the text measurements', () => {
    cacheRegistry.clearAll();
    new Vuetty({ cache: { layout: { textMeasurement: 3 } } });

    for (const text of ['a', 'b', 'c', 'd', 'e']) measureText(text);

    expect(cacheRegistry.getStats().textMeasurement).toEqual({ textMeasurements: 3, textCacheMaxSize: 3 });
  });

  test('sizes the BigText caches', () => {
    clearBigTextCache();
    new Vuetty({ cache: { components: { bigText: { figlet: 2, final: 1 } } } });

    for (const text of ['a', 'b', 'c']) renderBigText(text, {});

    expect(getBigTextCacheStats()).toMatchObject({
      figlet: { size: 2, maxSize: 2 },
      final: { size: 1, maxSize: 1 }
    });
  });

  test('sizes the Markdown cache of components already set up', () => {
    clearMarkdownCaches();
    const render = (content) => runSetup(Markdown, { content, padding: 0 })();
    render('one');
    render('two');
    expect(getMarkdownCacheStats().tokenCacheSize).toBe(2);

    new Vuetty({ cache: { components: { markdown: { tokens: 1 } } } });
    render('three');

    expect(getMarkdownCacheStats().tokenCacheSize).toBe(1);
  });

  test('can shrink a cache that is already full', () => {
    cacheRegistry.clearAll();
    for (const text of ['a', 'b', 'c', 'd', 'e']) measureText(text);

    new Vuetty({ cache: { layout: { textMeasurement: 2 } } });
    measureText('f');

    expect(cacheRegistry.getStats().textMeasurement.textMeasurements).toBe(2);
  });
});
