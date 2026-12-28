// src/core/viewportController.js
import { reactive } from 'vue';
import { processVisibleLines } from './lineCache.js';
import { measureText, getSpaces, truncateWithAnsi, getScrollRange } from '@utils/renderUtils.js';

const DEFAULT_ROWS = 24;
const DEFAULT_COLUMNS = 80;

/**
 * Window on the rendered output: terminal size, scrolling, and composition of
 * the lines to display.
 */
export class ViewportController {
  /**
   * @param {Object} options - Options of the Vuetty instance
   * @param {Object} hooks
   * @param {Function} hooks.getBackgroundCode - ANSI code of the theme background, or null
   * @param {Function} hooks.onScroll - The scroll offset changed
   * @param {Function} hooks.renderScroll - Display the output at the new offset
   * @param {Function} hooks.repaint - Same, repainting the whole screen
   */
  constructor(options, hooks) {
    this.hooks = hooks;
    this.output = '';

    this.viewport = {
      scrollOffset: 0,
      maxScrollOffset: 0,
      contentHeight: 0,
      terminalHeight: 0,
      terminalWidth: 0,
      enabled: true,
      autoScrollToBottom: true,
      mouseWheelEnabled: true,
      mouseWheelScrollLines: options.mouseWheelScrollLines ?? 3,
      scrollIndicatorMode: options.scrollIndicatorMode || 'reserved',
      mouseTrackingEnabled: options.mouseTrackingEnabled ?? true,
      ...options.viewport
    };

    // Provided to the components; version changes on resize to render them again
    this.viewportState = reactive({ version: 0, width: 0, height: 0 });

    // Lines of the output, split once per output
    this.resetVisibleLinesCache();

    this.scrollThrottleMs = options.scrollThrottleMs ?? 16; // ~60fps max
    this._lastScrollTime = 0;
    this._pendingScroll = null;
    this._accumulatedDelta = 0; // Total scroll during the throttle
  }

  // ----- Terminal size -----

  /**
   * Read the terminal size into the viewport
   */
  readTerminalDimensions() {
    const { viewport, viewportState } = this;
    viewport.terminalHeight = process.stdout.rows || DEFAULT_ROWS;
    viewport.terminalWidth = process.stdout.columns || DEFAULT_COLUMNS;

    // Reserve 1 line for scroll indicator if enabled
    if (viewport.scrollIndicatorMode === 'reserved') viewport.terminalHeight -= 1;

    viewportState.width = viewport.terminalWidth;
    viewportState.height = viewport.terminalHeight;
  }

  /**
   * Take a new terminal size into account, making components render again
   */
  refreshTerminalDimensions() {
    this.readTerminalDimensions();
    this.updateMaxScrollOffset();
    this.clampScrollOffset();
    this.viewportState.version++;
  }

  // ----- Output -----

  /**
   * @returns {boolean} Whether the output changed
   */
  setOutput(output) {
    const changed = this.output !== output;
    this.output = output;
    // Invalidate visible lines cache when content changes
    this.visibleLinesCache.output = null;
    return changed;
  }

  getOutputLines() {
    const cache = this.visibleLinesCache;
    if (cache.output !== this.output || !cache.lines) {
      cache.output = this.output;
      cache.lines = this.output.split('\n');
    }
    return cache.lines;
  }

  resetVisibleLinesCache() {
    this.visibleLinesCache = { lines: null, output: null };
  }

  updateContentHeight() {
    this.viewport.contentHeight = this.getOutputLines().length;
    this.updateMaxScrollOffset();
  }

  /**
   * Take the height of the current output into account, following its end if the
   * viewport was there
   */
  syncWithOutput() {
    const { viewport } = this;
    const previousHeight = viewport.contentHeight;
    this.updateContentHeight();

    if (viewport.autoScrollToBottom && previousHeight > 0 && viewport.contentHeight > previousHeight) {
      const previousMax = Math.max(0, previousHeight - viewport.terminalHeight);
      if (viewport.scrollOffset >= previousMax - 1) {
        viewport.scrollOffset = viewport.maxScrollOffset;
      }
    }

    this.clampScrollOffset();
  }

  /**
   * Compose what the terminal displays: the visible lines fitted to its width,
   * then the scroll indicator if needed
   */
  composeVisibleOutput() {
    const { scrollOffset, terminalHeight, terminalWidth } = this.viewport;

    // Pass theme background for full-width fill
    const lines = processVisibleLines(
      this.getOutputLines().slice(scrollOffset, scrollOffset + terminalHeight),
      terminalWidth,
      measureText,
      truncateWithAnsi,
      this.hooks.getBackgroundCode()
    );

    if (this.shouldShowScrollIndicator()) {
      lines.push(this.getScrollIndicator());
    }

    return lines.join('\n');
  }

  // ----- Scrolling -----

  updateMaxScrollOffset() {
    this.viewport.maxScrollOffset = Math.max(
      0,
      this.viewport.contentHeight - this.viewport.terminalHeight
    );
  }

  /**
   * Clamp scroll offset to valid bounds
   */
  clampScrollOffset() {
    const { viewport } = this;
    viewport.scrollOffset = Math.max(0, Math.min(viewport.scrollOffset, viewport.maxScrollOffset));
  }

  isAtBottom() {
    return this.viewport.scrollOffset >= this.viewport.maxScrollOffset;
  }

  /**
   * Move to an offset, without rendering
   * @returns {boolean} Whether the viewport moved
   */
  moveTo(offset) {
    const previousOffset = this.viewport.scrollOffset;
    this.viewport.scrollOffset = offset;
    this.clampScrollOffset();

    if (this.viewport.scrollOffset === previousOffset) return false;
    this.hooks.onScroll();
    return true;
  }

  /**
   * Scroll by N lines (negative: up), throttling renders during rapid scrolling
   */
  scrollBy(delta) {
    if (!this.moveTo(this.viewport.scrollOffset + delta)) return;

    const now = Date.now();
    if (now - this._lastScrollTime < this.scrollThrottleMs) {
      this._accumulatedDelta += delta;
      this._pendingScroll ??= setTimeout(() => this._flushScroll(), this.scrollThrottleMs);
      return;
    }

    this.cancelPendingScroll();
    this._lastScrollTime = now;
    this.hooks.renderScroll();
  }

  _flushScroll() {
    const delta = Math.abs(this._accumulatedDelta);
    this._pendingScroll = null;
    this._accumulatedDelta = 0;
    this._lastScrollTime = Date.now();

    // Hardware scroll regions can desync with rapid/accumulated scrolls:
    // resync the terminal after a large one
    if (delta > this.viewport.terminalHeight / 2) {
      this.hooks.repaint();
    } else {
      this.hooks.renderScroll();
    }
  }

  cancelPendingScroll() {
    clearTimeout(this._pendingScroll);
    this._pendingScroll = null;
    this._accumulatedDelta = 0;
  }

  // ----- Scroll indicator -----

  shouldShowScrollIndicator() {
    const effectiveHeight = this.viewport.scrollIndicatorMode === 'reserved'
      ? this.viewport.terminalHeight
      : (process.stdout.rows || DEFAULT_ROWS);

    return this.viewport.contentHeight > effectiveHeight;
  }

  /**
   * Generate scroll indicator text
   */
  getScrollIndicator() {
    const {
      scrollOffset,
      contentHeight,
      terminalHeight,
      terminalWidth,
      mouseTrackingEnabled
    } = this.viewport;
    const { start, end, percent } = getScrollRange(scrollOffset, terminalHeight, contentHeight);

    const atTop = scrollOffset === 0;
    const atBottom = scrollOffset >= Math.max(0, contentHeight - terminalHeight);

    let prefix = `↑ ${percent}% ↓ `;
    if (atTop && atBottom) prefix = '';
    else if (atTop) prefix = '[Top] ↓ ';
    else if (atBottom) prefix = '↑ [Bottom] ';

    const mode = mouseTrackingEnabled ? '[Scroll]' : '[Select]';
    const indicator = `${prefix}Lines ${start}-${end} of ${contentHeight} ${mode} (Alt+M)`;

    // Pad to full terminal width
    const padding = getSpaces(Math.max(0, terminalWidth - measureText(indicator)));

    // Apply theme background + dim style
    return `${this.hooks.getBackgroundCode() || ''}\x1b[2m${indicator}${padding}\x1b[0m`;
  }
}
