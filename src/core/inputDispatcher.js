// src/core/inputDispatcher.js
import {
  KEY_UP, KEY_DOWN, KEY_PAGEUP, KEY_PAGEDOWN,
  KEY_HOME, KEY_END, KEY_ESCAPE
} from '@utils/keyParser.js';

// Keys scrolling the viewport when no component is focused
const SCROLL_ACTIONS = {
  [KEY_PAGEUP]: 'pageUp',
  [KEY_PAGEDOWN]: 'pageDown',
  [KEY_UP]: 'scrollUp',
  [KEY_DOWN]: 'scrollDown',
  [KEY_HOME]: 'scrollToTop',
  [KEY_END]: 'scrollToBottom'
};

/**
 * Handles the input meant for the viewport, before the components see it
 */
export class InputDispatcher {
  /**
   * @param {Object} options
   * @param {Object} options.scroller - Receives scrollUp(), pageDown()... calls
   * @param {Object} options.viewport - Viewport state
   * @param {InputManager} options.inputManager
   * @param {ClickRouter} options.clickRouter
   */
  constructor({ scroller, viewport, inputManager, clickRouter }) {
    this.scroller = scroller;
    this.viewport = viewport;
    this.inputManager = inputManager;
    this.clickRouter = clickRouter;
    this.handle = this.handle.bind(this);
  }

  /**
   * @param {Object} event - Parsed key or mouse event
   * @returns {boolean} true if handled, false to pass it to the components
   */
  handle(event) {
    return event.action ? this.handleMouse(event) : this.handleKey(event);
  }

  handleKey({ key, shift }) {
    // Shift+Up/Down always scroll the viewport
    if (shift && (key === KEY_UP || key === KEY_DOWN)) {
      this.scroller[SCROLL_ACTIONS[key]]();
      return true;
    }

    const hasFocus = this.inputManager.getFocusedId() !== null;
    if (hasFocus) {
      if (key !== KEY_ESCAPE) return false;
      this.inputManager.blur();
      return true;
    }

    if (!Object.hasOwn(SCROLL_ACTIONS, key)) return false;
    this.scroller[SCROLL_ACTIONS[key]]();
    return true;
  }

  handleMouse(event) {
    if (!this.viewport.mouseWheelEnabled) return false;

    switch (event.action) {
      case 'wheel_up':
        if (!this.clickRouter.dispatch(event)) {
          this.scroller.scrollUp(this.viewport.mouseWheelScrollLines);
        }
        return true;
      case 'wheel_down':
        if (!this.clickRouter.dispatch(event)) {
          this.scroller.scrollDown(this.viewport.mouseWheelScrollLines);
        }
        return true;
      case 'left_click':
        return this.clickRouter.press(event);
      case 'left_release':
        return this.clickRouter.release(event);
      default:
        return false;
    }
  }
}
