// src/utils/hashUtils.js
/**
 * FNV-1a hash algorithm
 *
 * @see https://en.wikipedia.org/wiki/Fowler%E2%80%93Noll%E2%80%93Vo_hash_function
 */

const FNV_OFFSET_BASIS = 2166136261; // FNV-1a 32-bit offset basis
const FNV_PRIME = 16777619; // FNV-1a 32-bit prime

/**
 * Hash a string using FNV-1a algorithm (32-bit)
 *
 * @param {string} str - String to hash
 * @param {number} maxLen - Maximum length to hash (for performance). Default: Infinity for full string.
 * @returns {number} Unsigned 32-bit hash
 */
export function hashString(str, maxLen = Infinity) {
  if (!str) return 0;

  let hash = FNV_OFFSET_BASIS;
  const len = maxLen === Infinity ? str.length : Math.min(str.length, maxLen);

  // Unrolled loop for better performance on short strings
  let i = 0;
  const len4 = len - 3;

  // Process 4 chars at a time
  while (i < len4) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, FNV_PRIME);
    hash ^= str.charCodeAt(i + 1);
    hash = Math.imul(hash, FNV_PRIME);
    hash ^= str.charCodeAt(i + 2);
    hash = Math.imul(hash, FNV_PRIME);
    hash ^= str.charCodeAt(i + 3);
    hash = Math.imul(hash, FNV_PRIME);
    i += 4;
  }

  // Handle remaining chars
  while (i < len) {
    hash ^= str.charCodeAt(i++);
    hash = Math.imul(hash, FNV_PRIME);
  }

  return hash >>> 0; // Ensure unsigned 32-bit
}

/**
 * Create a cache key from content hash and optional width
 * Common pattern: combine content hash with width for layout caching
 *
 * @param {string} content - Content to hash
 * @param {number|string|null} width - Width value (optional)
 * @param {number} maxLen - Maximum content length to hash
 * @returns {string} Cache key in format "hash:width" or "hash:auto"
 */
export function createCacheKey(content, width = null, maxLen = Infinity) {
  const contentHash = hashString(content, maxLen);
  const widthStr = width !== null && width !== undefined ? String(width) : 'auto';
  return `${contentHash}:${widthStr}`;
}
