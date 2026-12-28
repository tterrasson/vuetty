// src/core/inputManager.js
import { ref } from 'vue';
import { parseKey, parseMouseEvent, KEY_TAB, KEY_CTRL_C } from '@utils/keyParser.js';

const BP_START = '\x1b[200~';
const BP_END = '\x1b[201~';
const BP_END_LEN = BP_END.length;
const ENABLE_BRACKETED_PASTE = '\x1b[?2004h';
const DISABLE_BRACKETED_PASTE = '\x1b[?2004l';

// Maximum paste size kept in memory (characters); the excess is dropped
export const MAX_PASTE_LENGTH = 1_000_000;

// How long a lone ESC waits for the rest of an escape sequence (ms).
// Over SSH/tmux, "\x1b[A" may arrive in several chunks.
export const ESCAPE_TIMEOUT = 25;

// Longest escape sequence waited for; anything longer is garbage
const MAX_SEQUENCE_LENGTH = 64;

// A chunk made only of Ctrl+C / Ctrl+D is a key press, not pasted content
const PASTE_ABORT_REGEX = /^[\x03\x04]+$/;

/**
 * InputManager - Centralized keyboard input handling for TUI
 *
 * Manages:
 * - Raw mode stdin
 * - Component registration
 * - Focus management
 * - Key event dispatching
 */
export class InputManager {
  constructor(options = {}) {
    this.components = new Map();
    this.componentOrder = [];
    this.focusedId = ref(null);
    this.enabled = false;
    this.onInputChange = options.onInputChange || (() => {});
    this.onExit = options.onExit || (() => {});
    this.viewportHandler = null;
    this.vuettyInstance = null;

    this.handleData = this.handleData.bind(this);
    this.buffer = '';
    this.disableCount = 0; // tells a running handleData() that its input was dropped
    this.escapeTimer = null;
    this.pasteCarry = ''; // end of a paste chunk that may be the start of BP_END
    this.pasteBuffer = null; // null = not in paste mode, string = accumulating bracketed paste
  }

  /**
   * Enable input handling - set stdin to raw mode
   */
  enable() {
    if (this.enabled) return;

    if (process.stdin.isTTY) {
      process.stdin.setRawMode(true);
    }

    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', this.handleData);

    if (process.stdout.isTTY) {
      process.stdout.write(ENABLE_BRACKETED_PASTE);
    }

    this.enabled = true;
  }

  /**
   * Disable input handling - restore stdin
   */
  disable() {
    if (!this.enabled) return;

    if (process.stdout.isTTY) {
      process.stdout.write(DISABLE_BRACKETED_PASTE);
    }

    process.stdin.removeListener('data', this.handleData);
    process.stdin.pause();

    if (process.stdin.isTTY) {
      process.stdin.setRawMode(false);
    }

    this.clearEscapeTimer();
    this.buffer = '';
    this.pasteCarry = '';
    this.pasteBuffer = null;
    this.disableCount++;
    this.enabled = false;
  }

  /**
   * Register a component to receive keyboard input
   *
   * @param {string} id
   * @param {Function} handler - (parsedKey) => boolean. Return true when the key
   *   is consumed, false to pass it on to the global shortcuts (the handlers
   *   registered with `focusable: false`).
   * @param {Object} [options] - pasteHandler, disabled, focusable
   */
  registerComponent(id, handler, options = {}) {
    this.components.set(id, {
      handler,
      pasteHandler: options.pasteHandler || null,
      disabled: options.disabled || false,
      focusable: options.focusable !== undefined ? options.focusable : true
    });

    // Avoid duplicate entries when re-registering an existing id
    if (!this.componentOrder.includes(id)) {
      this.componentOrder.push(id);
    }

    if (!this.focusedId.value && !options.disabled && options.focusable !== false) {
      this.focus(id);
    }
  }

  /**
   * Unregister a component
   */
  unregisterComponent(id) {
    this.components.delete(id);

    const index = this.componentOrder.indexOf(id);
    if (index !== -1) {
      this.componentOrder.splice(index, 1);
    }

    if (this.focusedId.value === id) {
      this.focusedId.value = null;
      this.focusNext();
    }
  }

  /**
   * Update component disabled state
   */
  setComponentDisabled(id, disabled) {
    const component = this.components.get(id);
    if (component) {
      component.disabled = disabled;

      if (disabled && this.focusedId.value === id) {
        this.focusNext();
      }
    }
  }

  /**
   * Set viewport-level key handler
   */
  setViewportHandler(handler) {
    this.viewportHandler = handler;
  }

  /**
   * Set reference to Vuetty instance
   */
  setVuettyInstance(vuetty) {
    this.vuettyInstance = vuetty;
  }

  /**
   * Blur the current component
   */
  blur() {
    if (this.focusedId.value) {
      this.focusedId.value = null;
      this.onInputChange();
      return true;
    }
    return false;
  }

  /**
   * Focus a specific component
   */
  focus(id) {
    const component = this.components.get(id);

    if (!component || component.disabled) {
      return false;
    }

    if (this.focusedId.value === id) {
      return false;
    }

    this.focusedId.value = id;
    this.onInputChange();
    return true;
  }

  /**
   * Focus next component (Tab key)
   */
  focusNext() {
    if (this.componentOrder.length === 0) {
      return false;
    }

    const currentIndex = this.componentOrder.indexOf(this.focusedId.value);
    let nextIndex = (currentIndex + 1) % this.componentOrder.length;

    let attempts = 0;
    while (attempts < this.componentOrder.length) {
      const nextId = this.componentOrder[nextIndex];
      const component = this.components.get(nextId);

      if (component && !component.disabled && component.focusable !== false) {
        return this.focus(nextId);
      }

      nextIndex = (nextIndex + 1) % this.componentOrder.length;
      attempts++;
    }

    this.focusedId.value = null;
    return false;
  }

  /**
   * Focus previous component (Shift+Tab)
   */
  focusPrevious() {
    if (this.componentOrder.length === 0) {
      return false;
    }

    const currentIndex = this.componentOrder.indexOf(this.focusedId.value);
    let prevIndex = currentIndex <= 0
      ? this.componentOrder.length - 1
      : currentIndex - 1;

    let attempts = 0;
    while (attempts < this.componentOrder.length) {
      const prevId = this.componentOrder[prevIndex];
      const component = this.components.get(prevId);

      if (component && !component.disabled && component.focusable !== false) {
        return this.focus(prevId);
      }

      prevIndex = prevIndex <= 0
        ? this.componentOrder.length - 1
        : prevIndex - 1;
      attempts++;
    }

    this.focusedId.value = null;
    return false;
  }

  /**
   * Check if a component is focused
   */
  isFocused(id) {
    return this.focusedId.value === id;
  }

  /**
   * Dispatch a fully-assembled paste to the focused component
   */
  handlePaste(text) {
    if (!this.focusedId.value) return;
    const component = this.components.get(this.focusedId.value);
    if (component && !component.disabled && component.pasteHandler) {
      component.pasteHandler(text);
      this.onInputChange();
    }
  }

  /**
   * Accumulate paste content up to MAX_PASTE_LENGTH.
   * Past the limit we stay in paste mode: leaving it would replay the rest
   * of the paste as key presses.
   */
  appendPaste(text) {
    this.pasteBuffer = (this.pasteBuffer ?? '') +
      text.slice(0, Math.max(0, MAX_PASTE_LENGTH - (this.pasteBuffer?.length ?? 0)));
  }

  /**
   * Leave paste mode and dispatch what was accumulated
   */
  finishPaste() {
    const text = this.pasteBuffer;
    this.pasteBuffer = null;
    this.handlePaste(text);
  }

  /**
   * Handle raw data received in paste mode
   */
  handlePasteData(data) {
    const content = this.pasteCarry + data;
    this.pasteCarry = '';

    const endIdx = content.indexOf(BP_END);
    if (endIdx !== -1) {
      const disableCount = this.disableCount;
      this.appendPaste(content.slice(0, endIdx));
      this.finishPaste();
      if (this.disableCount !== disableCount) return;
      const tail = content.slice(endIdx + BP_END_LEN);
      if (tail.length > 0) this.handleData(tail);
      return;
    }

    if (PASTE_ABORT_REGEX.test(data)) {
      // The end marker never came: drop the paste so the user can still quit
      this.pasteBuffer = null;
      this.handleData(data);
      return;
    }

    // The end marker may be split between two chunks
    let carryLength = Math.min(content.length, BP_END_LEN - 1);
    while (carryLength > 0 && !BP_END.startsWith(content.slice(-carryLength))) carryLength--;

    const end = content.length - carryLength;
    this.pasteCarry = content.slice(end);
    this.appendPaste(content.slice(0, end));
  }

  clearEscapeTimer() {
    if (this.escapeTimer !== null) {
      clearTimeout(this.escapeTimer);
      this.escapeTimer = null;
    }
  }

  /**
   * Emit the pending ESC as a key press if nothing completes it
   */
  scheduleEscape() {
    this.escapeTimer = setTimeout(() => {
      this.escapeTimer = null;
      if (this.buffer !== '\x1b') return;
      this.buffer = '';
      this.handleKeyPress('\x1b');
    }, ESCAPE_TIMEOUT);
  }

  /**
   * Handle raw data from stdin
   */
  handleData(data) {
    this.clearEscapeTimer();

    if (this.pasteBuffer !== null) {
      this.handlePasteData(data);
      return;
    }

    this.buffer += data;

    while (this.buffer.length > 0) {
      // Check for ANSI escape sequence
      if (this.buffer.startsWith('\x1b')) {
        let sequenceEnd = -1;
        let invalidAt = -1;

        // SGR mouse format: \x1b[<button;x;y;M or m
        if (this.buffer.startsWith('\x1b[<')) {
          const mouseMatch = this.buffer.match(/^\x1b\[<\d+;\d+;\d+[Mm]/);
          if (mouseMatch) {
            const sequence = mouseMatch[0];
            this.buffer = this.buffer.slice(sequence.length);
            this.handleMouseEvent(sequence);
            continue;
          } else if (this.buffer.match(/^\x1b\[<[\d;]*$/)) {
            // Incomplete mouse sequence
            if (this.buffer.length > MAX_SEQUENCE_LENGTH) this.buffer = '';
            break;
          }
        }

        // Normal/X10 extended format: \x1b[button;x;yM
        const normalMouseMatch = this.buffer.match(/^\x1b\[\d+;\d+;\d+M/);
        if (normalMouseMatch) {
          const sequence = normalMouseMatch[0];
          this.buffer = this.buffer.slice(sequence.length);
          this.handleMouseEvent(sequence);
          continue;
        }

        // CSI sequence: \x1b[<params><letter>
        if (this.buffer.length >= 2 && this.buffer[1] === '[') {
          for (let i = 2; i < this.buffer.length; i++) {
            const code = this.buffer.charCodeAt(i);
            // Not part of a sequence: drop what precedes and resume from here
            if (code < 0x20 || code > 0x7e) {
              invalidAt = i;
              break;
            }
            if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 126) {
              sequenceEnd = i + 1;
              break;
            }
          }
        } else if (this.buffer[1] === '\x1b') {
          // Escape pressed right before another sequence
          sequenceEnd = 1;
        } else if (this.buffer.length >= 2) {
          sequenceEnd = 2;
        }

        if (invalidAt > 0) {
          this.buffer = this.buffer.slice(invalidAt);
          continue;
        }

        if (sequenceEnd > 0) {
          const sequence = this.buffer.slice(0, sequenceEnd);
          this.buffer = this.buffer.slice(sequenceEnd);

          if (sequence === BP_START) {
            const rest = this.buffer;
            this.buffer = '';
            this.pasteBuffer = '';
            if (rest.length > 0) this.handlePasteData(rest);
            return;
          }

          this.handleKeyPress(sequence);
        } else if (this.buffer.length === 1) {
          this.scheduleEscape();
          break;
        } else {
          if (this.buffer.length > MAX_SEQUENCE_LENGTH) this.buffer = '';
          break;
        }
      } else {
        // Everything up to the next escape sequence is plain characters
        const escapeIndex = this.buffer.indexOf('\x1b');
        const end = escapeIndex === -1 ? this.buffer.length : escapeIndex;
        const plain = this.buffer.slice(0, end);
        this.buffer = this.buffer.slice(end);

        // Iterates by code point: an emoji is two code units
        const disableCount = this.disableCount;
        for (const char of plain) {
          this.handleKeyPress(char);
          // A key handler disabled the input: the rest was typed for nobody
          if (this.disableCount !== disableCount) return;
        }
      }
    }
  }

  /**
   * Handle a key press
   */
  handleKeyPress(str) {
    // Check for mouse event first
    const mouseEvent = parseMouseEvent(str);
    if (mouseEvent) {
      this.handleMouseEvent(str);
      return;
    }

    const parsedKey = parseKey(str);

    // Capture key event for debug server
    if (this.vuettyInstance?.debugServer) {
      this.vuettyInstance.debugServer.captureEvent('input.key', {
        key: parsedKey.key,
        char: parsedKey.char,
        shift: parsedKey.shift,
        ctrl: parsedKey.ctrl,
        alt: parsedKey.alt
      });
    }

    // Global: Ctrl+C exits
    if (parsedKey.key === KEY_CTRL_C) {
      this.onExit();
      return;
    }

    // Global: Alt+M toggles mouse tracking
    if (parsedKey.alt && parsedKey.key === 'm') {
      if (this.vuettyInstance) {
        this.vuettyInstance.toggleMouseTracking();
      }
      return;
    }

    // Tab navigation
    if (parsedKey.key === KEY_TAB) {
      if (parsedKey.shift) {
        this.focusPrevious();
      } else {
        this.focusNext();
      }
      return;
    }

    // Viewport-level keys
    if (this.viewportHandler) {
      const consumed = this.viewportHandler(parsedKey);
      if (consumed) {
        return;
      }
    }

    // Dispatch to focused component
    if (this.focusedId.value) {
      const component = this.components.get(this.focusedId.value);
      if (component && !component.disabled && component.handler) {
        const consumed = component.handler(parsedKey);
        if (consumed) {
          this.onInputChange();
          return;
        }
      }
    }

    // Dispatch to non-focusable components (global shortcuts)
    for (const componentId of this.componentOrder) {
      const component = this.components.get(componentId);

      if (!component || component.disabled || component.focusable !== false) {
        continue;
      }

      const consumed = component.handler(parsedKey);
      if (consumed) {
        this.onInputChange();
        return;
      }
    }
  }

  /**
   * Handle a mouse event
   * Wheel events and clicks are processed
   */
  handleMouseEvent(str) {
    const mouseEvent = parseMouseEvent(str);

    if (!mouseEvent) {
      return;
    }

    // Capture mouse event for debug server
    if (this.vuettyInstance?.debugServer) {
      this.vuettyInstance.debugServer.captureEvent('input.mouse', {
        action: mouseEvent.action,
        x: mouseEvent.x,
        y: mouseEvent.y,
        button: mouseEvent.button
      });
    }

    // Pass ALL mouse events to viewport handler
    if (this.viewportHandler) {
      const handled = this.viewportHandler(mouseEvent);
      if (handled) {
        return; // Event was consumed
      }
    }

    // If not handled, ignore
  }

  /**
   * Get current focused component ID
   */
  getFocusedId() {
    return this.focusedId.value;
  }

  /**
   * Get count of registered components
   */
  getComponentCount() {
    return this.components.size;
  }

  /**
   * Clear all components
   */
  clear() {
    this.components.clear();
    this.componentOrder = [];
    this.focusedId.value = null;
  }
}