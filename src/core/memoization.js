// src/core/memoization.js
/**
 * Memoization utilities for component rendering
 * Enables skipping render of unchanged subtrees via dirty flags
 */

/**
 * Check if a node can skip rendering
 */
export function canSkipRender(node) {
  if (!node) return false;
  return !node.isDirty && !node.childrenDirty && node.cachedOutput !== null;
}

/**
 * Render children with caching - avoids re-joining if unchanged
 *
 * @param {TUINode} node - Parent node
 * @param {Function} renderChildFn - Renders one child to a string
 * @param {string} separator - '' concatenates inline content (default),
 *   '\n' stacks children vertically and skips those without output
 */
export function renderChildrenCached(node, renderChildFn, separator = '') {
  if (!node.children || node.children.length === 0) {
    return '';
  }

  // Fast path: no children dirty and cache exists.
  // Clickable children must still be visited to register their position.
  if (!node.childrenDirty && node.cachedChildrenOutput !== null) {
    let hasClickableChild = false;
    for (let i = 0; i < node.children.length; i++) {
      if (node.children[i].cachedClickRegions) {
        hasClickableChild = true;
        break;
      }
    }
    if (!hasClickableChild) {
      return node.cachedChildrenOutput;
    }
  }

  const children = node.children;
  const len = children.length;
  const outputs = new Array(len);
  let anyChanged = false;

  for (let i = 0; i < len; i++) {
    const child = children[i];
    const prevOutput = child.cachedOutput;
    outputs[i] = renderChildFn(child);
    if (outputs[i] !== prevOutput) {
      anyChanged = true;
    }
  }

  // Only join if something changed
  if (anyChanged || node.cachedChildrenOutput === null) {
    node.cachedChildrenOutput = separator
      ? outputs.filter(Boolean).join(separator)
      : outputs.join('');
  }

  node.childrenDirty = false;
  return node.cachedChildrenOutput;
}

/**
 * Cache rendered output for a node
 */
export function cacheOutput(node, output) {
  if (!node) return;
  node.cachedOutput = output;
  node.isDirty = false;
  // The output was just recomputed (leaf nodes have no children to
  // re-render, container handlers re-render children themselves), so
  // the pending-children flag is consumed. Without this, childless
  // nodes keep childrenDirty=true forever and can never be skipped.
  node.childrenDirty = false;
}

/**
 * Mark node dirty and propagate childrenDirty to ancestors
 */
export function markSelfDirty(node) {
  if (!node) return;

  node.isDirty = true;
  node.cachedOutput = null;

  // Always go up to the root: an already flagged parent does not imply flagged
  // ancestors (a windowed parent consumes its flag without rendering every child)
  let parent = node.parent;
  while (parent) {
    parent.childrenDirty = true;
    parent.cachedOutput = null;
    parent = parent.parent;
  }
}

/**
 * Invalidate cache for a node
 * Explicitly null out all cached data to help garbage collection
 * Uses iterative approach for recursive mode to avoid stack overflow
 */
export function invalidateCache(node, recursive = false) {
  if (!node) return;

  if (!recursive) {
    // Non-recursive: just invalidate this node
    node.isDirty = true;
    node.childrenDirty = true;
    node.renderVersion++;
    node.cachedOutput = null;
    node.cachedChildrenOutput = null;
    node.cachedLayoutMetrics = null;
    node.cachedClickRegions = null;
    node.cachedDimensions = null;
    node.isLayoutDirty = true;
    node.parent?.markLayoutDirty();
    return;
  }

  // Metrics are only recomputed from the root
  node.parent?.markLayoutDirty();

  // Recursive mode: use iterative BFS to avoid stack overflow
  const queue = [node];
  let processed = 0;
  let index = 0;
  const MAX_NODES = 10000; // Safety limit

  while (index < queue.length && processed < MAX_NODES) {
    const current = queue[index++];
    processed++;

    current.isDirty = true;
    current.childrenDirty = true;
    current.renderVersion++;

    // Explicitly null out cached strings to help GC
    current.cachedOutput = null;
    current.cachedChildrenOutput = null;
    current.cachedLayoutMetrics = null;
    current.cachedClickRegions = null;
    current.cachedDimensions = null;
    current.isLayoutDirty = true;

    const children = current.children;
    if (children) {
      for (let i = 0; i < children.length; i++) {
        queue.push(children[i]);
      }
    }
  }
}
