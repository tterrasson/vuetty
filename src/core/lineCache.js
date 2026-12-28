// src/core/lineCache.js

/**
 * Line Cache - Caches truncated lines
 * Avoids expensive ANSI parsing on repeated lines.
 * Line widths are already cached by measureText().
 */

import { getCacheConfig } from '@infra/cacheConfig.js';
import { LRUCache } from '@infra/lruCache.js';
import { cacheRegistry } from '@infra/cacheRegistry.js';
import { getSpaces } from '@utils/renderUtils.js';

function getTruncateBuckets() {
  return getCacheConfig().line.truncateBuckets;
}

function getTruncatePerBucket() {
  return getCacheConfig().line.truncatePerBucket;
}

// Truncate cache, by width: width -> (line -> truncated line)
const truncateCacheByWidth = new Map();

/**
 * Get cached truncated line
 * @param {string} line - The line to truncate
 * @param {number} maxWidth - Maximum width
 * @param {Function} truncateFn - Function to truncate with ANSI support
 * @returns {string} Truncated line
 */
export function getCachedTruncate(line, maxWidth, truncateFn) {
  let cache = truncateCacheByWidth.get(maxWidth);
  if (!cache) {
    // Limit number of width buckets to prevent memory leak
    if (truncateCacheByWidth.size >= getTruncateBuckets()) {
      const firstKey = truncateCacheByWidth.keys().next().value;
      truncateCacheByWidth.delete(firstKey);
    }
    cache = new LRUCache(getTruncatePerBucket);
    truncateCacheByWidth.set(maxWidth, cache);
  }

  let result = cache.get(line);
  if (result === null) {
    result = truncateFn(line, maxWidth);
    cache.set(line, result);
  }
  return result;
}

/**
 * Process visible lines with caching
 * Truncates lines that exceed maxWidth and pads to full width with background
 *
 * @param {string[]} visibleLines - Lines to process
 * @param {number} maxWidth - Maximum terminal width
 * @param {Function} measureTextFn - Function to calculate terminal width
 * @param {Function} truncateWithAnsiFn - Function to truncate preserving ANSI codes
 * @param {string|null} bgAnsiCode - Optional ANSI background code to fill line
 * @returns {string[]} Processed lines
 */
export function processVisibleLines(
  visibleLines,
  maxWidth,
  measureTextFn,
  truncateWithAnsiFn,
  bgAnsiCode = null
) {
  const len = visibleLines.length;
  const result = new Array(len);

  for (let i = 0; i < len; i++) {
    const line = visibleLines[i];
    const width = measureTextFn(line);

    let processedLine;
    if (width > maxWidth) {
      processedLine = getCachedTruncate(line, maxWidth, truncateWithAnsiFn);
    } else {
      processedLine = line;
    }

    // Pad line to full width with background color
    if (bgAnsiCode) {
      const processedWidth = width > maxWidth ? maxWidth : width;
      const padding = maxWidth - processedWidth;
      // Apply bg, then content, then re-apply bg for padding (handles resets in content)
      result[i] = bgAnsiCode + processedLine + bgAnsiCode + getSpaces(padding) + '\x1b[0m';
    } else {
      result[i] = processedLine;
    }
  }

  return result;
}

/**
 * Clear the truncated lines (call on resize)
 */
export function clearLineCaches() {
  truncateCacheByWidth.clear();
}

/**
 * Get cache stats for debugging
 * @returns {object} Cache statistics
 */
export function getLineCacheStats() {
  let truncateTotal = 0;
  for (const cache of truncateCacheByWidth.values()) {
    truncateTotal += cache.size;
  }
  const truncateBuckets = getTruncateBuckets();
  const truncatePerBucket = getTruncatePerBucket();
  return {
    truncateBuckets: truncateCacheByWidth.size,
    truncateBucketsMaxSize: truncateBuckets,
    truncateCacheSize: truncateTotal,
    truncateMaxPerBucket: truncatePerBucket,
    maxPossibleMemory: truncateBuckets * truncatePerBucket
  };
}

cacheRegistry.register({ name: 'lineCache', clear: clearLineCaches, stats: getLineCacheStats });
