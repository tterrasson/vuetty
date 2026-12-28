// src/infra/textMeasurementCache.js

import { getCacheConfig } from './cacheConfig.js';
import { LRUCache } from './lruCache.js';
import { cacheRegistry } from './cacheRegistry.js';

/**
 * Display width of the texts already measured: text -> columns
 */
export const textMeasurementCache = new LRUCache(() => getCacheConfig().layout.textMeasurement);

cacheRegistry.register({
  name: 'textMeasurement',
  clear: () => textMeasurementCache.clear(),
  stats: () => ({
    textMeasurements: textMeasurementCache.size,
    textCacheMaxSize: textMeasurementCache.maxSize
  })
});
