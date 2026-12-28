// src/utils/dimensions.js

const NUMBER_REGEX = /^\s*[+-]?(?:\d+\.?\d*|\.\d+)\s*$/;
const PERCENT_REGEX = /^\s*[+-]?(?:\d+\.?\d*|\.\d+)%\s*$/;

/**
 * Resolve a width/height prop to a number of cells.
 *
 * @param {number|string|null|undefined} value - Number, numeric string or percentage
 * @param {number} [container] - Size percentages are relative to
 * @returns {number|undefined} undefined when the value cannot be resolved
 *   (not a number, or percentage of an unknown container)
 */
export function resolveDimension(value, container) {
  if (typeof value === 'string') {
    if (PERCENT_REGEX.test(value)) {
      return Number.isFinite(container) ? Math.floor(container * parseFloat(value) / 100) : undefined;
    }
    if (NUMBER_REGEX.test(value)) {
      return parseFloat(value);
    }
    return undefined;
  }
  return Number.isFinite(value) ? value : undefined;
}

export function isPercentage(value) {
  return typeof value === 'string' && PERCENT_REGEX.test(value);
}
