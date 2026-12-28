// src/core/renderHandlers.js
/**
 * Render handler system for modular component rendering
 * Each component registers its own render handler
 */

import { resolveDimension } from '@utils/dimensions.js';

/**
 * Context passed to render handlers
 * Provides everything a component needs to render itself
 */
export class RenderContext {
  constructor({ node, depth, absX, absY, inRow, width, height, pass, renderNodeFn }) {
    this.node = node;
    this.depth = depth;
    this.absX = absX;
    this.absY = absY;
    this.inRow = inRow;
    // Size imposed by the parent (Row/Col), undefined when it does not impose any
    this.imposedWidth = width;
    this.imposedHeight = height;
    this._pass = pass;
    this._renderNode = renderNodeFn;
  }

  /**
   * Props as set by the component. The width to draw may differ, see
   * getEffectiveWidth() and getSizedProps().
   */
  get props() {
    return this.node.props || {};
  }

  get text() {
    return this.node.text || '';
  }

  get children() {
    return this.node.children || [];
  }

  get metrics() {
    return this.node.cachedLayoutMetrics;
  }

  /**
   * Width to draw this node with: the one imposed by the parent, else the width
   * prop, else the width computed by the layout
   * (a percentage is resolved by the layout, hence read from the metrics)
   * @returns {number|null} null when unknown
   */
  getEffectiveWidth() {
    if (this.imposedWidth !== undefined) return this.imposedWidth;
    const width = resolveDimension(this.node.props?.width);
    if (width !== undefined) return width;
    if (this.metrics?.width) return this.metrics.width;
    return null;
  }

  /**
   * Props with the width to draw instead of the width prop. The node is never
   * modified.
   * @param {number|null} [width] - null keeps the prop, unless it is a string
   *   (percentage) no renderer could use
   * @returns {Object}
   */
  getSizedProps(width = this.getEffectiveWidth()) {
    const { props } = this;
    if (width === null && typeof props.width !== 'string') return props;
    return { ...props, width };
  }

  /**
   * Render a child node
   * @param {Object} child - Child node to render
   * @param {Object} options - Render options
   * @param {number} options.parentAbsX - Override parent absolute X
   * @param {number} options.yOffset - Y offset from parent
   * @param {boolean} options.inRow - Whether inside a Row
   * @param {number} options.width - Width imposed to the child
   * @param {number} options.height - Height imposed to the child
   * @returns {string} Rendered output
   */
  renderChild(child, options = {}) {
    return this._renderNode(child, this.depth + 1, {
      parentAbsX: options.parentAbsX ?? this.absX,
      parentAbsY: this.absY,
      yOffset: options.yOffset ?? 0,
      inRow: options.inRow ?? this.inRow,
      width: options.width,
      height: options.height,
      pass: this._pass
    });
  }
}

/**
 * Base class for render handlers
 * Each component should extend this and implement render()
 */
export class RenderHandler {
  /**
   * Render the component
   * @param {RenderContext} ctx - Render context
   * @returns {string} Rendered output
   */
  render(ctx) {
    throw new Error('render() must be implemented');
  }
}

/**
 * Registry of render handlers
 * Components register themselves at module load time
 */
class RenderHandlerRegistry {
  constructor() {
    this.handlers = new Map();
  }

  /**
   * Register a handler for a component type
   * @param {string} type - Component type (e.g., 'button', 'box')
   * @param {RenderHandler} handler - Handler instance
   */
  register(type, handler) {
    this.handlers.set(type, handler);
  }

  /**
   * Get handler for a component type
   * @param {string} type - Component type
   * @returns {RenderHandler|null}
   */
  get(type) {
    return this.handlers.get(type) || null;
  }

  /**
   * Check if handler exists for a component type
   * @param {string} type - Component type
   * @returns {boolean}
   */
  has(type) {
    return this.handlers.has(type);
  }

  /**
   * Unregister a handler
   * @param {string} type - Component type
   */
  unregister(type) {
    this.handlers.delete(type);
  }
}

// Singleton registry
export const renderHandlerRegistry = new RenderHandlerRegistry();
