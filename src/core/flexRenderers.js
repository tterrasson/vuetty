// src/core/flexRenderers.js

import { measureText, getSpaces, countLines } from '@utils/renderUtils.js';
import { adjustToHeight } from '@utils/heightUtils.js';
import { isPercentage, resolveDimension } from '@utils/dimensions.js';
import { RenderHandler, renderHandlerRegistry } from './renderHandlers.js';

/**
 * Render a flex row (horizontal layout)
 * @param {TUINode} node - Row node
 * @param {number} depth - Rendering depth
 * @param {Function} renderNode - Render function: (child, depth, options) => string
 *   options.yOffset: lines above the child, gaps and padding included
 *   options.width, options.height: size imposed to the child, if any
 * @returns {string} Rendered output
 */
export function renderFlexRow(node, depth, renderNode) {
  const {
    paddingTop,
    paddingBottom,
    padding = 0
  } = node.props || {};

  const effectivePaddingTop = paddingTop !== undefined && paddingTop !== null ? paddingTop : (padding || 0);
  const effectivePaddingBottom =
    paddingBottom !== undefined && paddingBottom !== null
      ? paddingBottom
      : (padding || 0);

  if (!node.children || node.children.length === 0) {
    if (effectivePaddingTop > 0 || effectivePaddingBottom > 0) {
      const emptyLines = [];
      for (let i = 0; i < effectivePaddingTop + effectivePaddingBottom; i++) {
        emptyLines.push('');
      }
      return emptyLines.join('\n');
    }
    return '';
  }

  const metrics = node.cachedLayoutMetrics || { children: [] };
  const children = node.children;
  const len = children.length;

  const items = [];
  let childIndex = 0;

  for (let i = 0; i < len; i++) {
    const child = children[i];
    if (child.type === 'comment') continue;

    const childMetrics = metrics.children[childIndex++];
    items.push({
      child,
      metrics: childMetrics,
      rendered: '',
      x: childMetrics?.x ?? 0,
      y: childMetrics?.y ?? 0,
      height: childMetrics?.height ?? 1
    });
  }

  const flexWrap = node.props?.flexWrap || 'nowrap';
  const responsive = node.props?.responsive;
  const wrapEnabled = flexWrap === 'wrap' || flexWrap === 'wrap-reverse' || responsive;

  // Lines are known before rendering, so that each child gets the Y offset of
  // the line it is drawn on (needed for click tracking)
  const rows = wrapEnabled && items.length > 1 ? groupItemsByRow(items) : [items];
  if (rows.length === 1) rows[0] = items;

  const lines = [];
  for (const rowItems of rows) {
    if (rows.length > 1) rowItems.sort((a, b) => a.x - b.x);

    const options = { yOffset: effectivePaddingTop + lines.length };
    for (const item of rowItems) {
      item.rendered = renderRowItem(item, depth + 1, renderNode, options);
    }
    for (const line of mergeRowItemsToLines(rowItems)) lines.push(line);
  }

  const result = lines.join('\n');

  return applyVerticalPadding(result, effectivePaddingTop, effectivePaddingBottom);
}

/**
 * Render a flex column (vertical layout with Yoga)
 * @param {TUINode} node - Col node
 * @param {number} depth - Rendering depth
 * @param {Function} renderNode - Render function: (child, depth, options) => string
 *   options.yOffset: lines above the child, gaps and padding included
 *   options.width, options.height: size imposed to the child, if any
 * @param {number} [width] - Width imposed by the parent of the column
 * @returns {string} Rendered output
 */
export function renderFlexCol(node, depth, renderNode, width) {
  const {
    gap = 0,
    paddingTop,
    paddingBottom,
    padding = 0
  } = node.props || {};

  const effectivePaddingTop = paddingTop !== undefined && paddingTop !== null ? paddingTop : (padding || 0);
  const effectivePaddingBottom =
    paddingBottom !== undefined && paddingBottom !== null
      ? paddingBottom
      : (padding || 0);

  if (!node.children || node.children.length === 0) {
    if (effectivePaddingTop > 0 || effectivePaddingBottom > 0) {
      const emptyLines = [];
      for (let i = 0; i < effectivePaddingTop + effectivePaddingBottom; i++) {
        emptyLines.push('');
      }
      return emptyLines.join('\n');
    }
    return '';
  }

  const explicitWidth = isPercentage(node.props?.width)
    ? node.cachedLayoutMetrics?.width
    : resolveDimension(node.props?.width);
  const parentWidth = explicitWidth ?? width ?? node.props?._injectedWidth;

  const metrics = node.cachedLayoutMetrics || { children: [] };

  const outputs = [];
  let childIndex = 0;

  // Track cumulative Y offset including gaps and padding
  let cumulativeY = effectivePaddingTop;

  for (const child of node.children) {
    if (child.type === 'comment') continue;

    const childMetrics = metrics.children[childIndex];
    childIndex++;

    // Add gap before this child (except first)
    if (outputs.length > 0 && gap > 0) {
      cumulativeY += gap;
    }

    if (!childMetrics) {
      const rendered = renderNode(child, depth + 1, { yOffset: cumulativeY });
      outputs.push(rendered);
      cumulativeY += countLines(rendered) || 1;
      continue;
    }

    const childProps = child.props || {};

    const shouldConstrainHeight = childMetrics.height > 0 && (
      childProps.flex !== undefined ||
      childProps.flexGrow !== undefined ||
      childProps.height !== undefined ||
      childProps._injectedHeight !== undefined ||
      child.type === 'col' ||
      child.type === 'row'
    );

    // A child with its own width keeps it, whatever the width of the column
    const hasOwnWidth = childProps.width !== null && childProps.width !== undefined;
    const childWidth = parentWidth !== null && parentWidth !== undefined && !hasOwnWidth
      ? parentWidth
      : childMetrics.width;

    const options = { yOffset: cumulativeY, width: childWidth };

    // Boxes and rows lay their content out in the imposed height, the output of
    // the others is adjusted to it
    const fitsHeightItself = child.type === 'box' || child.type === 'row';
    if (shouldConstrainHeight && fitsHeightItself) options.height = childMetrics.height;

    const rendered = renderNode(child, depth + 1, options);
    const output = shouldConstrainHeight && !fitsHeightItself
      ? adjustToHeight(rendered, childMetrics.height)
      : rendered;

    outputs.push(output);
    cumulativeY += countLines(output) || 1;
  }

  // Join with gap
  let result;
  if (gap > 0) {
    const separator = '\n' + '\n'.repeat(gap);
    result = outputs.join(separator);
  } else {
    result = outputs.join('\n');
  }

  return applyVerticalPadding(result, effectivePaddingTop, effectivePaddingBottom);
}

// Helper functions

// Apply vertical padding around already-rendered content
function applyVerticalPadding(result, paddingTop, paddingBottom) {
  if (paddingTop <= 0 && paddingBottom <= 0) return result;
  if (!result) return '\n'.repeat(Math.max(0, paddingTop + paddingBottom - 1));
  return '\n'.repeat(Math.max(0, paddingTop)) + result + '\n'.repeat(Math.max(0, paddingBottom));
}

// Merge horizontally-positioned rendered items into output lines
function mergeRowItemsToLines(items) {
  const len = items.length;

  const itemLines = new Array(len);
  let maxHeight = 0;

  for (let i = 0; i < len; i++) {
    const lines = items[i].rendered.split('\n');
    itemLines[i] = { lines, x: items[i].x };
    if (lines.length > maxHeight) maxHeight = lines.length;
  }

  const outputLines = new Array(maxHeight);

  for (let lineIndex = 0; lineIndex < maxHeight; lineIndex++) {
    let line = '';
    let currentX = 0;

    for (let i = 0; i < len; i++) {
      const item = itemLines[i];
      const contentLine = item.lines[lineIndex] || '';
      const targetX = item.x;

      if (targetX > currentX) {
        line += getSpaces(targetX - currentX);
        currentX = targetX;
      }

      line += contentLine;
      currentX += measureText(contentLine);
    }

    outputLines[lineIndex] = line;
  }

  return outputLines;
}

function groupItemsByRow(items) {
  if (items.length === 0) return [];

  const sorted = items.slice().sort((a, b) => a.y - b.y);

  const rows = [];
  let currentRow = [sorted[0]];
  let currentRowBottom = sorted[0].y + (sorted[0].height || 1);

  for (let i = 1; i < sorted.length; i++) {
    const item = sorted[i];
    const itemHeight = item.height || 1;

    if (item.y >= currentRowBottom) {
      rows.push(currentRow);
      currentRow = [item];
      currentRowBottom = item.y + itemHeight;
    } else {
      currentRow.push(item);
      currentRowBottom = Math.max(currentRowBottom, item.y + itemHeight);
    }
  }
  rows.push(currentRow);

  return rows;
}

function renderRowItem({ child, metrics }, depth, renderNode, options) {
  const shouldConstrainWidth = metrics?.width > 0 && (
    child.type === 'col' ||
    child.type === 'box' ||
    child.props.flex !== undefined ||
    child.props.width !== undefined
  );

  return renderNode(child, depth, shouldConstrainWidth ? { ...options, width: metrics.width } : options);
}

/**
 * Render handler for row
 */
class RowRenderHandler extends RenderHandler {
  render(ctx) {
    return renderFlexRow(ctx.node, ctx.depth, (child, _depth, options) =>
      ctx.renderChild(child, { ...options, inRow: true }));
  }
}

/**
 * Render handler for col
 */
class ColRenderHandler extends RenderHandler {
  render(ctx) {
    return renderFlexCol(ctx.node, ctx.depth, (child, _depth, options) =>
      ctx.renderChild(child, { ...options, inRow: false }), ctx.imposedWidth);
  }
}

renderHandlerRegistry.register('row', new RowRenderHandler());
renderHandlerRegistry.register('col', new ColRenderHandler());
