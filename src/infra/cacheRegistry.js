// src/infra/cacheRegistry.js

/**
 * Registry of the module-level caches.
 * Each module declares its own, so that they can all be cleared or inspected
 * without knowing them.
 */
class CacheRegistry {
  constructor() {
    this.caches = new Map();
  }

  /**
   * Register a cache
   * @param {Object} cache
   * @param {string} cache.name - Unique name, key of its statistics
   * @param {Function} cache.clear - Drop every entry
   * @param {Function} cache.stats - Return a plain object describing the cache
   */
  register({ name, clear, stats }) {
    this.caches.set(name, { clear, stats });
  }

  /**
   * Clear every registered cache
   */
  clearAll() {
    for (const { clear } of this.caches.values()) clear();
  }

  /**
   * Get the statistics of every registered cache, by name.
   * A failing cache reports its error instead of hiding the others.
   */
  getStats() {
    const stats = {};
    for (const [name, cache] of this.caches) {
      try {
        stats[name] = cache.stats();
      } catch (error) {
        stats[name] = { error: error.message };
      }
    }
    return stats;
  }
}

export const cacheRegistry = new CacheRegistry();
