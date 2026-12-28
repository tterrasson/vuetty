// src/infra/lruCache.js

/**
 * Size-bounded cache evicting the least recently used entries.
 *
 * Recency is approximated with the "second chance" algorithm: a hit only flags
 * the entry, and the eviction moves flagged entries to the end instead of
 * dropping them. Hits are far more frequent than evictions, so this avoids
 * reordering the Map on every read.
 *
 * @example
 * const cache = new LRUCache(2);
 * cache.set('x', 10);
 * cache.set('y', 20);
 * cache.get('x'); // 'x' was used recently
 * cache.set('z', 30); // 'y' is evicted (not 'x')
 */
export class LRUCache {
  /**
   * @param {number|Function} maxSize - Maximum number of entries, or a function
   *   returning it (read on every insertion, for sizes that may be reconfigured)
   */
  constructor(maxSize = 100) {
    this._maxSize = maxSize;
    this.cache = new Map(); // key -> { value, used }
  }

  get maxSize() {
    return typeof this._maxSize === 'function' ? this._maxSize() : this._maxSize;
  }

  /**
   * Get a value from the cache
   * @param {*} key - Cache key
   * @returns {*} The cached value, or null if not found
   */
  get(key) {
    const entry = this.cache.get(key);
    if (entry === undefined) return null;
    entry.used = true;
    return entry.value;
  }

  /**
   * Set a value in the cache
   * @param {*} key - Cache key
   * @param {*} value - Value to cache
   */
  set(key, value) {
    const maxSize = this.maxSize;
    // A non-positive or invalid capacity means "no caching"
    if (!(maxSize > 0)) {
      this.cache.clear();
      return;
    }

    const entry = this.cache.get(key);
    if (entry !== undefined) {
      entry.value = value;
      entry.used = true;
      if (this.cache.size > maxSize) this._evict(maxSize);
      return;
    }

    if (this.cache.size >= maxSize) this._evict(maxSize - 1);
    this.cache.set(key, { value, used: false });
  }

  /**
   * Drop entries until at most `targetSize` remain
   */
  _evict(targetSize) {
    // Entries moved to the end are visited again, unflagged: this terminates
    for (const [key, entry] of this.cache) {
      this.cache.delete(key);
      if (entry.used) {
        entry.used = false;
        this.cache.set(key, entry);
      } else if (this.cache.size <= targetSize) {
        return;
      }
    }
  }

  /**
   * Check if a key exists in the cache
   * @param {*} key - Cache key
   * @returns {boolean} True if key exists
   */
  has(key) {
    return this.cache.has(key);
  }

  /**
   * Clear all entries from the cache
   */
  clear() {
    this.cache.clear();
  }

  /**
   * Get the current size of the cache
   * @returns {number} Number of entries in cache
   */
  get size() {
    return this.cache.size;
  }
}
