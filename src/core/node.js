// src/core/node.js
/**
 * TUINode - Represents a node in the TUI tree
 */
export class TUINode {
  constructor(type) {
    this.type = type;
    this.props = {};
    this.children = [];
    this.parent = null;
    this._siblingIndex = -1; // Last known position in parent.children, see indexOfChild()
    this.text = '';

    // Memoization flags
    this.isDirty = true;
    this.childrenDirty = true;
    this.renderVersion = 0;
    this.cachedOutput = null;
    this.cachedChildrenOutput = null;

    // Layout flags
    this.isLayoutDirty = true;
    this.cachedLayoutMetrics = null;

    // Size imposed by the parent (Row/Col) when the cached output was rendered
    this.renderedWidth = undefined;
    this.renderedHeight = undefined;

    // Click handling
    this.componentId = null;  // Link to interactive component
    this.clickable = false;   // Flag for quick filtering
    this.cachedClickRegions = null; // Regions of this subtree, replayed when it is skipped
    this.cachedDimensions = null;   // { output, width, height } of the last measured output
  }

  /**
   * Position of a child, or -1.
   * The renderer looks nodes up on every component update: try the last known
   * position and its neighbors before scanning the whole list.
   */
  indexOfChild(child) {
    if (!child) return -1;

    const children = this.children;
    const hint = child._siblingIndex;
    let index;
    if (children[hint] === child) index = hint;
    else if (children[hint - 1] === child) index = hint - 1;
    else if (children[hint + 1] === child) index = hint + 1;
    else index = children.indexOf(child);

    child._siblingIndex = index;
    return index;
  }

  /**
   * Child following the given one, or null
   */
  childAfter(child) {
    const index = this.indexOfChild(child);
    if (index === -1) return null;
    const next = this.children[index + 1] || null;
    // Siblings are usually visited in order
    if (next) next._siblingIndex = index + 1;
    return next;
  }

  appendChild(child) {
    if (child.parent) {
      child.parent.removeChild(child);
    }
    child.parent = this;
    child._siblingIndex = this.children.length;
    this.children.push(child);
  }

  removeChild(child) {
    const index = this.indexOfChild(child);
    if (index !== -1) {
      this.children.splice(index, 1);
      child.parent = null;
      child._siblingIndex = -1;
      child.clearCaches();
    }
  }

  insertBefore(child, anchor) {
    if (child.parent) {
      child.parent.removeChild(child);
    }
    child.parent = this;

    const index = this.indexOfChild(anchor);
    child._siblingIndex = index !== -1 ? index : this.children.length;
    if (index !== -1) {
      anchor._siblingIndex = index + 1;
      this.children.splice(index, 0, child);
    } else {
      this.children.push(child);
    }
  }

  setText(text) {
    this.text = text;
  }

  setProps(props) {
    Object.assign(this.props, props);
  }

  /**
   * Mark this node as dirty (does not propagate)
   * Use markSelfDirty() from memoization.js for proper propagation
   */
  markDirty() {
    this.isDirty = true;
    this.cachedOutput = null;
    this.renderVersion++;
  }

  /**
   * Mark layout as dirty (propagates to ancestors)
   */
  markLayoutDirty() {
    this.isLayoutDirty = true;
    this.renderVersion++;

    if (this.parent) {
      this.parent.markLayoutDirty();
    }
  }

  /**
   * Invalidate children cache
   */
  invalidateChildrenCache() {
    this.childrenDirty = true;
    this.cachedChildrenOutput = null;
    this.cachedOutput = null;
  }

  /**
   * Clear all caches to help garbage collection
   * Call this when a node is removed from the tree
   */
  clearCaches() {
    this.cachedOutput = null;
    this.cachedChildrenOutput = null;
    this.cachedLayoutMetrics = null;
    this.cachedClickRegions = null;
    this.cachedDimensions = null;
    this.isDirty = true;
    this.childrenDirty = true;
    this.isLayoutDirty = true;
  }

  /**
   * Deep cleanup - clears this node and all descendants
   * Use when unmounting or removing large subtrees
   */
  cleanup() {
    this.clearCaches();
    this.parent = null;
    this.props = {};
    this.text = '';
    this.componentId = null;

    // Recursively cleanup children
    for (let i = 0; i < this.children.length; i++) {
      this.children[i].cleanup();
    }
    this.children = [];
  }
}

/**
 * TextNode - Represents a text node
 */
export class TextNode extends TUINode {
  constructor(text = '') {
    super('text');
    this.text = text;
  }
}

/**
 * CommentNode - Represents a comment node (Vue internals)
 */
export class CommentNode extends TUINode {
  constructor(text = '') {
    super('comment');
    this.text = text;
  }
}