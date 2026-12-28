// src/core/terminalLifecycle.js
import { spawnSync } from 'node:child_process';
import { colorToOSC11 } from '@utils/colorUtils.js';
import { SYNC_START, SYNC_END } from '@utils/renderUtils.js';

const ENTER_ALT_SCREEN = '\x1b[?1049h';
const EXIT_ALT_SCREEN = '\x1b[?1049l';
const CLEAR_SCREEN = '\x1b[2J\x1b[H';
const SHOW_CURSOR = '\x1b[?25h';
const HIDE_CURSOR = '\x1b[?25l';
// Normal tracking (no drags) + SGR mouse mode
const ENABLE_MOUSE = '\x1b[?1000h\x1b[?1006h';
const DISABLE_MOUSE = '\x1b[?1006l\x1b[?1000l';
const RESET_BACKGROUND = '\x1b]111\x07';

/**
 * Sequence setting the background color of the terminal itself (OSC 11)
 */
function backgroundSequence(color) {
  const rgb = color ? colorToOSC11(color) : null;
  return rgb ? `\x1b]11;${rgb}\x07` : '';
}

/**
 * Takes over the terminal and gives it back: alternate screen, cursor, mouse
 * tracking, signals, resize events and hand-off to external programs.
 *
 * Each transition is a single write, so that nothing gets interleaved.
 */
export class TerminalLifecycle {
  /**
   * @param {Object} options
   * @param {Function} options.onResize - Called once a resize has settled
   */
  constructor({ onResize }) {
    this.onResize = onResize;
    this.externalProcessRunner = spawnSync;

    this._signalHandlers = null;
    this._isWatchingResize = false;
    this._resizeTimeout = null;
    this._resizeStartTime = null;

    this.handleResize = this.handleResize.bind(this);
    this.restore = this.restore.bind(this);
  }

  /**
   * Take over the terminal
   */
  enter({ background, mouseTracking }) {
    process.stdout.write(
      ENTER_ALT_SCREEN + CLEAR_SCREEN +
      backgroundSequence(background) +
      HIDE_CURSOR +
      (mouseTracking ? ENABLE_MOUSE : '')
    );
  }

  /**
   * Give the terminal back
   */
  leave({ mouseTracking }) {
    process.stdout.write(
      SYNC_START +
      (mouseTracking ? DISABLE_MOUSE : '') +
      RESET_BACKGROUND + EXIT_ALT_SCREEN + SHOW_CURSOR +
      SYNC_END
    );
  }

  /**
   * Emergency exit, when the process is about to end
   */
  restore() {
    this.cancelPendingResize();
    process.stdout.write(SHOW_CURSOR + EXIT_ALT_SCREEN);
  }

  setMouseTracking(enabled) {
    process.stdout.write(enabled ? ENABLE_MOUSE : DISABLE_MOUSE);
  }

  /**
   * Restore the terminal whatever ends the process
   */
  watchSignals() {
    const exitWith = (code, ...messages) => {
      this.restore();
      if (messages.length > 0) console.error(...messages);
      process.exit(code);
    };

    // Keep references to every registered handler so they can all be removed
    this._signalHandlers = {
      exit: this.restore,
      SIGTERM: () => exitWith(0),
      SIGHUP: () => exitWith(0),
      uncaughtException: (error) => exitWith(1, 'Uncaught exception:', error),
      unhandledRejection: (reason, promise) =>
        exitWith(1, 'Unhandled rejection at:', promise, 'reason:', reason)
    };

    for (const [signal, handler] of Object.entries(this._signalHandlers)) {
      process.on(signal, handler);
    }
  }

  unwatchSignals() {
    for (const [signal, handler] of Object.entries(this._signalHandlers ?? {})) {
      process.removeListener(signal, handler);
    }
    this._signalHandlers = null;
  }

  watchResize() {
    if (this._isWatchingResize) return;
    this._isWatchingResize = true;
    process.on('SIGWINCH', this.handleResize);
  }

  unwatchResize() {
    this.cancelPendingResize();
    if (!this._isWatchingResize) return;
    this._isWatchingResize = false;
    process.removeListener('SIGWINCH', this.handleResize);
  }

  /**
   * Handle a resize event (SIGWINCH), waiting for the size to settle
   */
  handleResize() {
    clearTimeout(this._resizeTimeout);
    this._resizeStartTime ??= Date.now();

    // Use a longer debounce during rapid resizing to reduce CPU usage
    const elapsed = Date.now() - this._resizeStartTime;
    const debounceMs = elapsed < 500 ? 100 : 50;

    this._resizeTimeout = setTimeout(() => {
      this._resizeTimeout = null;
      this._resizeStartTime = null;
      this.onResize();
    }, debounceMs);
  }

  cancelPendingResize() {
    clearTimeout(this._resizeTimeout);
    this._resizeTimeout = null;
    this._resizeStartTime = null;
  }

  /**
   * Run an external program in the terminal, then take the terminal over again
   *
   * @param {string} command
   * @param {string[]} args
   * @param {Object} spawnOptions
   * @param {Object} state - What to suspend and restore
   * @param {boolean} state.preserveAlternateBuffer - Keep the alternate screen
   * @param {boolean} state.mouseTracking
   * @param {string} state.background
   * @returns {Object} Spawn result
   */
  runExternal(command, args, spawnOptions, { preserveAlternateBuffer, mouseTracking, background }) {
    const wasWatchingResize = this._isWatchingResize;

    try {
      this.unwatchResize();

      process.stdout.write(
        SYNC_START + SHOW_CURSOR +
        (mouseTracking ? DISABLE_MOUSE : '') +
        (preserveAlternateBuffer ? CLEAR_SCREEN : RESET_BACKGROUND + EXIT_ALT_SCREEN) +
        SYNC_END
      );

      return this.externalProcessRunner(command, args, { ...spawnOptions, stdio: 'inherit' });
    } finally {
      process.stdout.write(
        SYNC_START +
        (preserveAlternateBuffer ? '' : ENTER_ALT_SCREEN) + CLEAR_SCREEN +
        backgroundSequence(background) +
        HIDE_CURSOR +
        (mouseTracking ? ENABLE_MOUSE : '') +
        SYNC_END
      );

      if (wasWatchingResize) this.watchResize();
    }
  }
}
