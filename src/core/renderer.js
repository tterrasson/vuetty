// src/core/renderer.js
import { createRenderer } from 'vue';
import { TUINode, TextNode, CommentNode } from './node.js';
import { renderToString } from './render.js';
import { markSelfDirty } from './memoization.js';
import { isLayoutAffectingChange } from './layoutPropRegistry.js';

/**
 * Custom Vue renderer for TUI
 */
export function createTUIRenderer(options = {}) {
  const {
    onUpdate = () => {},
    rootContainer = null,
    beforeRender = () => {},
    afterRender = () => {},
    canRender = () => true,
    onError = (error) => console.error('[Vuetty] Render error:', error)
  } = options;

  const renderer = createRenderer({
    createElement(type) {
      return new TUINode(type);
    },

    createText(text) {
      return new TextNode(text);
    },

    createComment(text) {
      return new CommentNode(text);
    },

    setText(node, text) {
      if (node.text !== text) {
        node.setText(text);
        markSelfDirty(node);
        node.markLayoutDirty();
        triggerUpdate();
      }
    },

    setElementText(node, text) {
      if (node.text !== text) {
        node.setText(text);
        markSelfDirty(node);
        node.markLayoutDirty();
        triggerUpdate();
      }
    },

    insert(child, parent, anchor = null) {
      if (anchor) {
        parent.insertBefore(child, anchor);
      } else {
        parent.appendChild(child);
      }

      markSelfDirty(child);
      parent.invalidateChildrenCache();
      parent.markLayoutDirty();
      triggerUpdate();
    },

    remove(child) {
      const parent = child.parent;
      if (parent) {
        parent.removeChild(child);
        parent.invalidateChildrenCache();
        markSelfDirty(parent);
        parent.markLayoutDirty();
        triggerUpdate();
      }
    },

    patchProp(node, key, prevValue, nextValue) {
      // Capture component metadata (don't store in props)
      if (key === '_componentId') {
        node.componentId = nextValue;
        return;
      }
      if (key === '_clickable') {
        node.clickable = nextValue;
        return;
      }

      if (nextValue == null) {
        delete node.props[key];
      } else {
        node.props[key] = nextValue;
      }

      // Vue also patches some props whose value did not change
      if (prevValue !== nextValue) {
        markSelfDirty(node);
        if (isLayoutAffectingChange(key, prevValue, nextValue)) {
          node.markLayoutDirty();
        }
        triggerUpdate();
      }
    },

    parentNode(node) {
      return node.parent;
    },

    nextSibling(node) {
      return node.parent ? node.parent.childAfter(node) : null;
    },

    querySelector() {
      return null;
    },

    setScopeId() {},

    cloneNode(node) {
      const cloned = new TUINode(node.type);
      cloned.props = { ...node.props };
      cloned.text = node.text;
      return cloned;
    },

    insertStaticContent(content, parent, anchor) {
      const textNode = new TextNode(content);
      if (anchor) {
        parent.insertBefore(textNode, anchor);
      } else {
        parent.appendChild(textNode);
      }
      markSelfDirty(textNode);
      parent.invalidateChildrenCache();
      parent.markLayoutDirty();
      triggerUpdate();
      return [textNode, textNode];
    }
  });

  // Render scheduling state
  let renderScheduled = false;
  let updateNeeded = false;
  let lastRenderOutput = '';

  function triggerUpdate() {
    updateNeeded = true;
    if (!renderScheduled) {
      scheduleRender();
    }
  }

  function scheduleRender() {
    if (renderScheduled) return;
    renderScheduled = true;
    Promise.resolve().then(performRender);
  }

  function performRender() {
    renderScheduled = false;
    updateNeeded = false;

    // Runs in a microtask: an uncaught error here would be an unhandled
    // rejection and kill the process
    try {
      renderRoot();
    } catch (error) {
      // Whatever is on screen may be stale: do not skip the next output
      lastRenderOutput = '';
      onError(error);
    }

    // Handle updates that arrived during render
    if (updateNeeded) {
      scheduleRender();
    }
  }

  function renderRoot() {
    const startTime = performance.now();

    if (rootContainer && canRender()) {
      beforeRender(rootContainer);
      const output = renderToString(rootContainer);
      afterRender(rootContainer);

      // Only update if output changed
      if (output !== lastRenderOutput) {
        lastRenderOutput = output;
        onUpdate(output);

        if (renderer.vuettyInstance?.debugServer) {
          const duration = performance.now() - startTime;
          renderer.vuettyInstance.debugServer.captureRenderComplete({
            duration,
            outputLength: output.length,
            rootContainer
          });
        }
      }
    }
  }

  // Coalesced render pass, without repainting when the output is unchanged
  renderer.requestUpdate = triggerUpdate;

  renderer.forceUpdate = () => {
    lastRenderOutput = '';
    triggerUpdate();
  };

  renderer.vuettyInstance = null;

  return renderer;
}
