// src/core/render.js
import { canSkipRender, cacheOutput, renderChildrenCached } from './memoization.js';
import { RenderPass } from './renderPass.js';
import { countLines, measureText } from '@utils/renderUtils.js';
import { renderHandlerRegistry, RenderContext } from './renderHandlers.js';

import './flexRenderers.js';

// ============================================================
// Utility Functions
// ============================================================

/**
 * Width and height of an output, kept on the node as long as it renders the same
 */
function measureOutput(node, output) {
  if (node.cachedDimensions?.output === output) return node.cachedDimensions;

  let width = 0;
  let height = 0;
  for (const line of output.split('\n')) {
    width = Math.max(width, measureText(line));
    height++;
  }

  node.cachedDimensions = { output, width, height };
  return node.cachedDimensions;
}

/**
 * Register a clickable node
 */
function registerClickableNode(pass, node, absX, absY, depth, output, index) {
  const props = node.props || {};
  const isClickable = props._clickable || node.clickable;
  const componentId = props._componentId || node.componentId;

  if (!isClickable || !componentId) return;

  let width = 0;
  let height = 0;

  // Always calculate dimensions from output if available (most accurate)
  if (output) {
    const dims = measureOutput(node, output);
    width = dims.width;
    height = dims.height;
  } else {
    // Fallback to cached metrics only if no output
    const metrics = node.cachedLayoutMetrics;
    width = metrics?.width || 0;
    height = metrics?.height || 0;
  }

  if (width > 0 && height > 0) {
    pass.registerClickRegion({
      componentId,
      x: Math.round(absX),
      y: Math.round(absY),
      width: Math.round(width),
      height: Math.round(height),
      depth,
      nodeType: node.type
    }, index);
  }
}

// ============================================================
// Main Render Function
// ============================================================

/**
 * Render a node to string
 *
 * @param {TUINode} node - Node to render
 * @param {number} depth - Current render depth
 * @param {Object} options - Render options
 * @param {number} options.parentAbsX - Parent's absolute X (DON'T add node's relX, we do it here)
 * @param {number} options.parentAbsY - Parent's absolute Y
 * @param {number} options.yOffset - Additional Y offset from parent (for gaps/padding)
 * @param {boolean} options.inRow - Whether inside a Row
 * @param {number} options.width - Width imposed by the parent (Row/Col), if any
 * @param {number} options.height - Height imposed by the parent (Row/Col), if any
 * @param {RenderPass} options.pass - Render pass this node belongs to
 */
export function renderNode(node, depth = 0, options = {}) {
  if (!node) return '';

  const {
    parentAbsX = 0,
    parentAbsY = 0,
    yOffset = 0,
    inRow = false,
    width,
    height,
    pass = new RenderPass()
  } = options;

  pass.stats.totalNodes++;

  if (node.type === 'comment') return '';

  // Get Yoga metrics for this node
  const metrics = node.cachedLayoutMetrics;
  const relX = metrics?.x || 0;

  // Calculate absolute position
  // parentAbsX is the parent's absolute X, we add this node's relative X
  const absX = parentAbsX + relX;
  const absY = parentAbsY + yOffset;

  // An output rendered under other constraints is stale
  if (node.renderedWidth !== width || node.renderedHeight !== height) {
    node.renderedWidth = width;
    node.renderedHeight = height;
    node.isDirty = true;
    node.cachedOutput = null;
  }

  // Memoization check
  if (canSkipRender(node)) {
    pass.stats.skippedNodes++;

    // The whole subtree is skipped: put its regions back at the current position
    if (node.cachedClickRegions) {
      pass.replayClickRegions(node.cachedClickRegions, absX, absY);
    } else {
      registerClickableNode(pass, node, absX, absY, depth, node.cachedOutput);
    }

    return node.cachedOutput;
  }

  const regionStart = pass.clickRegions.length;

  // Create render context
  const ctx = new RenderContext({
    node,
    depth,
    absX,
    absY,
    inRow,
    width,
    height,
    pass,
    renderNodeFn: renderNode
  });

  // Get handler for this node type
  const handler = renderHandlerRegistry.get(node.type);
  let output;

  if (handler) {
    output = handler.render(ctx);
  } else {
    // Default fallback: render children or text
    let innerYOffset = 0;
    const childrenOutput = renderChildrenCached(node, (child) => {
      const childOut = renderNode(child, depth + 1, {
        parentAbsX: absX,
        parentAbsY: absY,
        yOffset: innerYOffset,
        inRow,
        pass
      });

      // Prefer cached line count when available to avoid rescanning strings
      innerYOffset += child.actualRenderedHeight ?? countLines(childOut);
      return childOut;
    }, '\n');
    output = node.text || childrenOutput;
  }

  // Track rendered height
  node.actualRenderedHeight = countLines(output);

  // Register clickable region, below the ones of its children
  registerClickableNode(pass, node, absX, absY, depth, output, regionStart);
  node.cachedClickRegions = pass.captureClickRegions(regionStart, absX, absY);

  cacheOutput(node, output);
  return output;
}

/**
 * Main render function.
 * Leaves the clickable regions and the statistics of the pass on the root, as
 * `_clickRegions` and `_renderStats`.
 */
export function renderToString(root) {
  if (!root) return '';

  const pass = new RenderPass();
  const startTime = performance.now();

  let result;
  try {
    result = renderRootContent(root, pass);
  } finally {
    pass.stats.renderTime = performance.now() - startTime;
    root._clickRegions = pass.clickRegions;
    root._renderStats = pass.stats;
  }

  return result.endsWith('\n') ? result : result + '\n';
}

function renderRootContent(root, pass) {
  if (root.children?.length > 0) {
    const outputs = [];
    let cumulativeY = 0;

    for (const child of root.children) {
      if (child.type === 'comment') continue;

      // Don't add child's relX here - renderNode will do it
      const output = renderNode(child, 0, {
        parentAbsX: 0,
        parentAbsY: 0,
        yOffset: cumulativeY,
        inRow: false,
        pass
      });

      if (output) {
        outputs.push(output);
        cumulativeY += countLines(output);
      }
    }

    return outputs.join('\n');
  }

  return renderNode(root, 0, {
    parentAbsX: 0,
    parentAbsY: 0,
    yOffset: 0,
    inRow: false,
    pass
  });
}
