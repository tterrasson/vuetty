// src/core/clickRouter.js
import { ClickMap } from './clickMap.js';

/**
 * Routes mouse events to the component under the pointer
 */
export class ClickRouter {
  /**
   * @param {Object} options
   * @param {number} options.maxRegions - Clickable regions tracked at once
   * @param {number} options.maxHandlers - Handlers kept, the oldest ones are dropped
   * @param {TUINode} options.root - Root of the rendered tree
   * @param {Object} options.viewport - Viewport state
   * @param {Function} options.onHandled - A component handled an event
   * @param {Function} options.capture - Report a debug event: (type, payload)
   */
  constructor({ maxRegions, maxHandlers, root, viewport, onHandled, capture }) {
    this.clickMap = new ClickMap(maxRegions);
    this.maxHandlers = maxHandlers;
    this.root = root;
    this.viewport = viewport;
    this.onHandled = onHandled;
    this.capture = capture;

    this.handlers = new Map(); // componentId → handler, oldest registration first
    this._pressedId = null; // component to notify of the release
  }

  register(componentId, handler) {
    // Registering again makes it the most recent one
    this.handlers.delete(componentId);
    this.handlers.set(componentId, handler);

    while (this.handlers.size > this.maxHandlers) {
      this.handlers.delete(this.handlers.keys().next().value);
    }
  }

  unregister(componentId) {
    this.handlers.delete(componentId);
    if (this._pressedId === componentId) this._pressedId = null;
  }

  /**
   * The regions or the scroll offset may have changed
   */
  invalidate() {
    this.clickMap.invalidate();
  }

  /**
   * Rebuild the click map if needed
   */
  refresh() {
    if (this.clickMap.isDirty) {
      this.clickMap.build(this.root, this.viewport.scrollOffset, this.viewport.terminalHeight);
    }
  }

  /**
   * Same as refresh(), after a render that may have moved the viewport over
   * unchanged regions
   */
  syncScroll() {
    if (this.clickMap.isDirty) this.refresh();
    else this.clickMap.adjustForScroll(this.viewport.scrollOffset);
  }

  /**
   * Component at a position (1-indexed terminal coordinates), or null
   */
  hitTest(x, y) {
    this.refresh();
    return this.clickMap.hitTest(x, y);
  }

  /**
   * Handle a click
   * @returns {boolean} Whether a component received it
   */
  press(event) {
    const { x, y } = event;
    const componentId = this.hitTest(x, y);
    this.capture('input.click', { x, y, componentId, handled: !!componentId });

    const handler = this.handlers.get(componentId);
    if (!handler) return false;

    this._pressedId = componentId;
    handler(event);
    this.onHandled();
    return true;
  }

  /**
   * Handle a mouse release: it goes to the pressed component, wherever the
   * pointer is
   * @returns {boolean} Whether a component received it
   */
  release(event) {
    const componentId = this._pressedId;
    if (!componentId) return false;

    this._pressedId = null;
    this.capture('input.release', { x: event.x, y: event.y, componentId });

    const handler = this.handlers.get(componentId);
    if (!handler) return false;

    handler({ ...event, action: 'left_release' });
    this.onHandled();
    return true;
  }

  /**
   * Offer an event (wheel) to the components under the pointer, from the
   * topmost one, until one uses it
   * @returns {boolean} Whether a component used it
   */
  dispatch(event) {
    this.refresh();
    const isUsed = this.clickMap.hitTestAll(event.x, event.y)
      .some(componentId => this.handlers.get(componentId)?.(event));
    if (!isUsed) return false;

    this.onHandled();
    return true;
  }

  clear() {
    this.handlers.clear();
    this.clickMap.clear();
    this._pressedId = null;
  }
}
