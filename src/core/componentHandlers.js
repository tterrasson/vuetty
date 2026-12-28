// src/core/componentHandlers.js
/**
 * Component-specific layout handlers for Yoga tree building
 * Each handler encapsulates the layout logic for a specific component type
 */

import Yoga from 'yoga-layout';
import { measureText, extractTextContent, wrapItems, countLines } from '@utils/renderUtils.js';
import { calculateTextHeight, calculateBigTextHeight } from '@utils/heightUtils.js';
import { resolveDimension, isPercentage } from '@utils/dimensions.js';

/**
 * Enforce an explicit height.
 * min/max prevent Yoga from resizing the container beyond the requested height.
 * @returns {boolean} false when there is no usable height
 */
function applyExplicitHeight(yogaNode, height) {
  if (isPercentage(height)) {
    yogaNode.setHeightPercent(parseFloat(height));
    return true;
  }

  const resolved = resolveDimension(height);
  if (resolved === undefined) return false;

  yogaNode.setHeight(resolved);
  yogaNode.setMinHeight(resolved);
  yogaNode.setMaxHeight(resolved);
  return true;
}

/**
 * Width available for the text of a node
 */
function getAvailableWidth(props, containerWidth) {
  return resolveDimension(props.width, containerWidth) ?? props._injectedWidth ?? containerWidth;
}

/**
 * Whether a component displays its hint, one line shown while it has the focus
 */
function hasHintLine({ isFocused, disabled, hint }) {
  return Boolean(isFocused) && !disabled && hint !== false && hint !== '';
}

/**
 * Base class for component handlers
 * Subclasses can override applyLayout() to customize layout behavior
 */
class ComponentHandler {
  /**
   * Apply component-specific layout to the Yoga node
   * @param {YogaNode} yogaNode - The Yoga node to configure
   * @param {TUINode} tuiNode - The TUI node with props
   * @param {Object} context - Layout context (containerWidth, containerHeight, etc.)
   * @returns {Object} - Metadata (e.g., { hasTextBoxes: true })
   */
  applyLayout(yogaNode, tuiNode, context) {
    // Default: no-op
    return {};
  }

  /**
   * Height of a node whose content wraps, once its width is computed
   * (called when applyLayout() returned `hasTextBoxes`)
   * @returns {number|null} null when the height does not depend on the width
   */
  measureHeight(tuiNode, width) {
    return null;
  }
}

/**
 * Handler for root container
 */
class RootHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    const { containerWidth, containerHeight } = context;
    yogaNode.setFlexDirection(Yoga.FLEX_DIRECTION_COLUMN);
    yogaNode.setWidth(containerWidth);
    if (containerHeight && containerHeight !== Infinity) {
      yogaNode.setHeight(containerHeight);
      yogaNode.setMaxHeight(containerHeight); // Prevent root from exceeding terminal height
    }
    yogaNode.setAlignItems(Yoga.ALIGN_STRETCH);
    return {};
  }
}

/**
 * Handler for Row components
 */
class RowHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    const props = tuiNode.props || {};
    yogaNode.setFlexDirection(Yoga.FLEX_DIRECTION_ROW);
    if (props.width === undefined || props.width === null) {
      yogaNode.setWidthPercent(100);
    }

    // Apply explicit height if specified
    if (applyExplicitHeight(yogaNode, props.height)) {
      // Nothing else constrains the height
    } else if (props._injectedHeight !== undefined && props._injectedHeight !== null) {
      // Use injected height from parent context
      yogaNode.setMaxHeight(props._injectedHeight);
      if (process.env.DEBUG_FLEX) {
        console.log(`[DEBUG] ${tuiNode.type}Handler: setting maxHeight=${props._injectedHeight} (from injected)`);
      }
    }

    return {};
  }
}

/**
 * Handler for Col components
 */
class ColHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    yogaNode.setFlexDirection(Yoga.FLEX_DIRECTION_COLUMN);

    // Apply explicit height if specified
    const props = tuiNode.props || {};
    const { containerHeight } = context;

    if (applyExplicitHeight(yogaNode, props.height)) {
      if (process.env.DEBUG_FLEX) {
        console.log(`[DEBUG] ColHandler: setting height=${props.height}`);
      }
    } else if (props._injectedHeight !== undefined && props._injectedHeight !== null) {
      // Use injected height from parent context
      yogaNode.setMaxHeight(props._injectedHeight);
      if (process.env.DEBUG_FLEX) {
        console.log(`[DEBUG] ColHandler: setting maxHeight=${props._injectedHeight} (from injected)`);
      }
    } else if (containerHeight && containerHeight !== Infinity) {
      // Use container height as constraint (from layout engine)
      // Set both height and maxHeight to enforce the limit
      yogaNode.setHeight(containerHeight);
      yogaNode.setMaxHeight(containerHeight);
      if (process.env.DEBUG_FLEX) {
        console.log(`[DEBUG] ColHandler: setting height+maxHeight=${containerHeight} (from containerHeight)`);
      }
    }

    return {};
  }
}

/**
 * Handler for Text nodes
 */
class TextHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    const textContent = tuiNode.text || '';
    const textWidth = measureText(textContent);
    yogaNode.setWidth(textWidth);
    yogaNode.setHeight(1);
    return {};
  }
}

/**
 * Handler for Textbox nodes
 */
class TextboxHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    const { containerWidth } = context;
    const props = tuiNode.props || {};
    const textContent = extractTextContent(tuiNode);

    const availableWidth = getAvailableWidth(props, containerWidth);

    const textHeight = calculateTextHeight(textContent, availableWidth);
    yogaNode.setHeight(textHeight);

    return { hasTextBoxes: true };
  }

  measureHeight(tuiNode, width) {
    return calculateTextHeight(extractTextContent(tuiNode), width);
  }
}

/**
 * Handler for BigText nodes
 */
class BigTextHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    const props = tuiNode.props || {};
    const textContent = extractTextContent(tuiNode);
    const font = props.font || 'Standard';
    const bigTextHeight = calculateBigTextHeight(textContent, font);
    yogaNode.setHeight(bigTextHeight);

    if (props.width === undefined && props.flex === undefined) {
      yogaNode.setWidthPercent(100);
    }
    return {};
  }
}

/**
 * Handler for Divider nodes
 */
class DividerHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    const props = tuiNode.props || {};
    yogaNode.setHeight(1);
    if (props.length !== undefined) {
      yogaNode.setWidth(props.length);
    } else if (props.width === undefined && props.flex === undefined) {
      yogaNode.setWidthPercent(100);
    }
    return {};
  }
}

/**
 * Handler for Table nodes
 */
class TableHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    const props = tuiNode.props || {};
    const label = props.label || '';
    const tableHeight = props.height || 10;
    const headers = props.headers || [];
    const rows = props.rows || [];
    const showHeader = props.showHeader !== false;

    if (headers.length === 0 && rows.length === 0) {
      let height = 3;
      if (label) height += 1;
      yogaNode.setHeight(height);
    } else {
      let height = 1;
      if (label) height += 1;
      if (showHeader && headers.length > 0) {
        height += 2;
      }
      height += tableHeight;
      height += 1;
      if (hasHintLine(props)) height += 1;
      if (rows.length > tableHeight) height += 1;
      yogaNode.setHeight(height);
    }

    if (props.width === undefined && props.flex === undefined) {
      yogaNode.setWidthPercent(100);
    }
    return {};
  }
}

/**
 * Handler for Image nodes
 */
class ImageHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    const props = tuiNode.props || {};
    const lines = props.imageLines || 1;
    yogaNode.setHeight(lines);
    if (props.width === undefined && props.flex === undefined) {
      yogaNode.setWidthPercent(100);
    }
    return {};
  }
}

/**
 * Handler for Newline nodes
 */
class NewlineHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    const props = tuiNode.props || {};
    const count = props.count || 1;
    yogaNode.setHeight(Math.max(1, count));
    return {};
  }
}

/**
 * Handler for Spacer nodes
 */
class SpacerHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    const props = tuiNode.props || {};
    const lines = props.lines || 1;
    yogaNode.setHeight(Math.max(1, lines));
    return {};
  }
}

/**
 * Handler for Button nodes
 */
class ButtonHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    const props = tuiNode.props || {};
    const label = props.label || '';
    const bracketWidth = 1;
    const paddingWidth = 2;
    const buttonWidth = (bracketWidth * 2) + paddingWidth + measureText(label);

    // The label wraps inside a button with its own width
    const width = resolveDimension(props.width, context.containerWidth);
    const labelHeight = width === undefined
      ? countLines(label)
      : calculateTextHeight(label, Math.max(1, width - bracketWidth * 2 - paddingWidth));
    yogaNode.setHeight(Math.max(1, labelHeight) + 2);
    if (props.width === undefined && props.flex === undefined) {
      yogaNode.setWidth(buttonWidth);
    }
    return {};
  }
}

/**
 * Handler for TextInput nodes
 */
class TextInputHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    const { containerWidth } = context;
    const props = tuiNode.props || {};
    const label = props.label || '';
    const rows = props.rows || 3;
    const minRows = props.minRows || 1;
    const maxRows = props.maxRows;
    const autoResize = props.autoResize || false;
    const text = props.text || '';
    const validationError = props.validationError;

    const availableWidth = getAvailableWidth(props, containerWidth);

    let effectiveRows = rows;
    if (autoResize) {
      const visualLineCount = text ? calculateTextHeight(text, availableWidth) : minRows;
      effectiveRows = Math.max(minRows, visualLineCount);
      if (maxRows) effectiveRows = Math.min(effectiveRows, maxRows);
    }

    let height = 1 + effectiveRows + 1;
    if (label) height += 1;
    if (validationError) {
      height += 1;
    } else if (hasHintLine(props)) {
      height += 1;
    }

    yogaNode.setHeight(height);

    // A fixed width is the content width, borders come on top of it
    const contentWidth = resolveDimension(props.width);
    if (contentWidth !== undefined) yogaNode.setWidth(contentWidth + 2);
    // Don't force width - let parent flex container control sizing
    return {};
  }
}

/**
 * Shared layout for vertical list components (Checkbox, Radiobox, SelectInput).
 * Computes height from visible options and width from the widest option label.
 * @param {YogaNode} yogaNode - Yoga node to configure
 * @param {Object} props - Component props
 * @param {number} widthPadding - Extra columns added to the widest option label, borders included
 */
function applyVerticalListLayout(yogaNode, props, widthPadding) {
  const label = props.label || '';
  const maxHeight = props.height || 10;
  const options = props.options || [];

  const visibleOptions = options.length === 0 ? 1 : Math.min(maxHeight, options.length);
  let totalHeight = 1 + visibleOptions + 1;
  if (label) totalHeight += 1;
  if (hasHintLine(props) && options.length > 0) totalHeight += 1;
  if (options.length > maxHeight) totalHeight += 1;

  yogaNode.setHeight(totalHeight);

  if (props.width === undefined && props.flex === undefined) {
    let maxWidth = 20;
    for (let i = 0; i < options.length; i++) {
      const optLabel = options[i].label || String(options[i].value);
      const width = measureText(optLabel);
      if (width > maxWidth) maxWidth = width;
    }
    yogaNode.setWidth(maxWidth + widthPadding);
    // Labels too long for the parent are truncated
    if (props.maxWidth === undefined) yogaNode.setMaxWidthPercent(100);
  }
}

const NO_OPTIONS_WIDTH = 'No options'.length;

// '[✓] ' and the like
const CHOICE_MARK_WIDTH = 4;

function getChoiceWidths(options) {
  return options.map(option => CHOICE_MARK_WIDTH + measureText(option.label || String(option.value)));
}

/**
 * Handler for Checkbox and Radiobox nodes
 */
class ChoiceListHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    const props = tuiNode.props || {};
    if (props.direction !== 'horizontal') {
      applyVerticalListLayout(yogaNode, props, 8);
      return {};
    }

    yogaNode.setHeight(this.measureHeight(tuiNode, getAvailableWidth(props, context.containerWidth)));

    if (props.width === undefined && props.flex === undefined) {
      const widths = getChoiceWidths(props.options || []);
      const spacing = (props.itemSpacing ?? 2) * Math.max(0, widths.length - 1);
      const total = widths.reduce((sum, width) => sum + width, spacing);
      yogaNode.setWidth(Math.max(total, NO_OPTIONS_WIDTH, measureText(props.label || '')));
      // Too many options for the parent are wrapped
      if (props.maxWidth === undefined) yogaNode.setMaxWidthPercent(100);
    }
    return { hasTextBoxes: true };
  }

  measureHeight(tuiNode, width) {
    const props = tuiNode.props || {};
    if (props.direction !== 'horizontal') return null;

    const labelHeight = props.label ? 1 : 0;
    const widths = getChoiceWidths(props.options || []);
    if (widths.length === 0) return labelHeight + 1;
    return labelHeight + wrapItems(widths, props.itemSpacing ?? 2, width).length + (hasHintLine(props) ? 1 : 0);
  }
}

/**
 * Handler for SelectInput nodes
 */
class SelectInputHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    const props = tuiNode.props || {};
    applyVerticalListLayout(yogaNode, props, 6);
    return {};
  }
}

/**
 * Handler for Box nodes
 */
class BoxHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    const props = tuiNode.props || {};
    const border = props.border;
    const padding = props.padding || 0;
    const bg = props.bg;

    const hasBorder = border !== false;
    const hasBg = !!bg;

    if (!hasBorder && padding === 0 && !hasBg) {
      // Transparent box
    } else if (hasBorder) {
      yogaNode.setBorder(Yoga.EDGE_ALL, 1);
    } else if (hasBg) {
      yogaNode.setPadding(Yoga.EDGE_TOP, 1);
      yogaNode.setPadding(Yoga.EDGE_BOTTOM, 1);
    }

    // Adjust maxHeight to account for borders and padding
    // maxHeight should constrain content, not the whole box including chrome
    if (props.maxHeight !== undefined) {
      const borderHeight = hasBorder ? 2 : (hasBg ? 2 : 0);
      const paddingHeight = padding * 2; // top + bottom
      const adjustedMaxHeight = props.maxHeight + borderHeight + paddingHeight;
      yogaNode.setMaxHeight(adjustedMaxHeight);
    }

    return {};
  }
}

/**
 * Handler for Tree nodes
 */
class TreeHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    const props = tuiNode.props || {};
    const data = props.data || [];

    /**
     * Count total visible nodes in tree
     */
    function countNodes(nodes) {
      if (!nodes || nodes.length === 0) return 0;

      let count = 0;
      for (const node of nodes) {
        // Not rendered either
        if (!node || typeof node !== 'object') continue;

        count++; // This node
        if (node.children && node.children.length > 0) {
          count += countNodes(node.children);
        }
      }
      return count;
    }

    const totalLines = countNodes(data);
    yogaNode.setHeight(Math.max(1, totalLines));

    if (props.width === undefined && props.flex === undefined) {
      yogaNode.setWidthPercent(100);
    }

    return {};
  }
}

/**
 * Handler for VirtualList nodes
 */
class VirtualListHandler extends ComponentHandler {
  applyLayout(yogaNode, tuiNode, context) {
    const props = tuiNode.props || {};
    const height = props.height || 1;

    yogaNode.setHeight(height);
    yogaNode.setMinHeight(height);
    yogaNode.setMaxHeight(height);

    if (props.width === undefined && props.flex === undefined) {
      yogaNode.setWidthPercent(100);
    }

    return {};
  }
}

/**
 * Registry of component handlers
 * Can be extended by registering custom handlers
 */
class ComponentHandlerRegistry {
  constructor() {
    this.handlers = new Map();
    this._registerDefaultHandlers();
  }

  _registerDefaultHandlers() {
    this.register('root', new RootHandler());
    this.register('row', new RowHandler());
    this.register('col', new ColHandler());
    this.register('text', new TextHandler());
    this.register('textbox', new TextboxHandler());
    this.register('bigtext', new BigTextHandler());
    this.register('divider', new DividerHandler());
    this.register('table', new TableHandler());
    this.register('image', new ImageHandler());
    this.register('newline', new NewlineHandler());
    this.register('spacer', new SpacerHandler());
    this.register('button', new ButtonHandler());
    this.register('textinput', new TextInputHandler());
    this.register('checkbox', new ChoiceListHandler());
    this.register('radiobox', new ChoiceListHandler());
    this.register('selectinput', new SelectInputHandler());
    this.register('box', new BoxHandler());
    this.register('tree', new TreeHandler());
    this.register('virtuallist', new VirtualListHandler());
  }

  /**
   * Register a handler for a component type
   * @param {string} type - Component type
   * @param {ComponentHandler} handler - Handler instance
   */
  register(type, handler) {
    this.handlers.set(type, handler);
  }

  /**
   * Get handler for a component type
   * @param {string} type - Component type
   * @returns {ComponentHandler|null}
   */
  get(type) {
    return this.handlers.get(type) || null;
  }

  /**
   * Check if a handler exists for a component type
   * @param {string} type - Component type
   * @returns {boolean}
   */
  has(type) {
    return this.handlers.has(type);
  }
}

// Export singleton registry
export const componentHandlerRegistry = new ComponentHandlerRegistry();

// Export base class for extensions
export { ComponentHandler };
