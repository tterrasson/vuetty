// src/core/cacheManager.js
import { cacheRegistry } from '@infra/cacheRegistry.js';
import { clearLineCaches } from './lineCache.js';
import { invalidateCache } from './memoization.js';

const toMB = (bytes = 0) => Math.round(bytes / 1024 / 1024 * 100) / 100;

/**
 * Invalidation and diagnostics of everything a Vuetty instance caches, along
 * with the module-level caches shared by all of them
 */
export class CacheManager {
  /**
   * @param {Vuetty} vuetty
   */
  constructor(vuetty) {
    this.vuetty = vuetty;
  }

  /**
   * Drop what depends on the terminal width
   */
  invalidateLayout() {
    const { rootContainer, layoutEngine, viewportController, clickRouter } = this.vuetty;

    clearLineCaches();
    viewportController.resetVisibleLinesCache();
    layoutEngine?.invalidateLayout(rootContainer);
    invalidateCache(rootContainer, true);
    clickRouter.invalidate();
  }

  /**
   * Drop everything to reclaim memory
   */
  clearAll() {
    const { rootContainer, layoutEngine, logUpdate, viewportController, clickRouter } = this.vuetty;

    layoutEngine?.clearCache();
    // Shared by all instances
    cacheRegistry.clearAll();
    viewportController.resetVisibleLinesCache();
    invalidateCache(rootContainer, true);
    clickRouter.clickMap.clear();
    logUpdate?.clear();

    // Force GC if available (requires --expose-gc flag)
    globalThis.gc?.();
  }

  /**
   * @returns {Object} Memory statistics
   */
  getStats() {
    const { rootContainer, viewportController, clickRouter } = this.vuetty;
    const memory = process.memoryUsage();

    return {
      timestamp: Date.now(),
      caches: {
        ...cacheRegistry.getStats(),
        clickMap: clickRouter.clickMap.getStats(),
        clickHandlers: clickRouter.handlers.size
      },
      nodeTree: countNodes(rootContainer),
      viewport: {
        contentHeight: viewportController.viewport.contentHeight,
        outputLength: viewportController.output.length,
        visibleLinesCached: viewportController.visibleLinesCache.output !== null
      },
      process: {
        heapUsedMB: toMB(memory.heapUsed),
        heapTotalMB: toMB(memory.heapTotal),
        rssMB: toMB(memory.rss),
        externalMB: toMB(memory.external)
      }
    };
  }
}

function countNodes(node, depth = 0) {
  const stats = {
    total: 1,
    maxDepth: depth,
    withCache: node.cachedOutput !== null ? 1 : 0,
    withLayoutCache: node.cachedLayoutMetrics !== null ? 1 : 0
  };

  for (const child of node.children) {
    const childStats = countNodes(child, depth + 1);
    stats.total += childStats.total;
    stats.maxDepth = Math.max(stats.maxDepth, childStats.maxDepth);
    stats.withCache += childStats.withCache;
    stats.withLayoutCache += childStats.withLayoutCache;
  }

  return stats;
}
