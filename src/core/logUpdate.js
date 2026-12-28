// src/core/logUpdate.js

/**
 * LogUpdate - Efficient terminal rendering with line diffing
 * Uses synchronized output to prevent tearing
 */
import {
  SYNC_START,
  SYNC_END,
  ERASE_LINE,
  CURSOR_HOME,
  CLEAR_BELOW,
  SHOW_CURSOR
} from '@utils/renderUtils.js';

export class LogUpdate {
  // Pre-allocated cursor sequences for performance
  static cursorCache = (() => {
    const cache = new Array(500);
    for (let i = 0; i < 500; i++) {
      cache[i] = `\x1b[${i + 1};1H`;
    }
    return cache;
  })();

  static cursorTo(row) {
    return LogUpdate.cursorCache[row] ?? `\x1b[${row + 1};1H`;
  }

  constructor(stream = process.stdout) {
    this.stream = stream;
    this.previousLines = [];
    this.previousLineCount = 0;
    this.previousContent = '';
    this.bufferParts = [];
  }

  /**
   * Count the lines that differ
   * @private
   */
  _countChangedLines(newLines, prevLines) {
    const maxLines = Math.max(newLines.length, prevLines.length);
    let count = 0;
    for (let i = 0; i < maxLines; i++) {
      if (newLines[i] !== prevLines[i]) count++;
    }
    return count;
  }

  /**
   * Render with line diffing and synchronized output
   */
  render(content) {
    // Fast path: identical content
    if (content === this.previousContent) {
      return;
    }
    this.previousContent = content;

    const newLines = content.split('\n');
    const prevLines = this.previousLines;
    const newLineCount = newLines.length;
    const prevLineCount = prevLines.length;

    const changedCount = this._countChangedLines(newLines, prevLines);

    if (changedCount === 0) {
      // No changes at all - early return
      this.previousLines = newLines;
      this.previousLineCount = newLineCount;
      return;
    }

    this.bufferParts.length = 0;
    this.bufferParts.push(SYNC_START);

    if (prevLineCount === 0 || Math.abs(newLineCount - prevLineCount) > 20) {
      this._fullRedraw(newLines);
    } else {
      this._incrementalUpdate(newLines, prevLines, changedCount);
    }

    this.bufferParts.push(SYNC_END);
    this.stream.write(this.bufferParts.join(''));

    this.previousLines = newLines;
    this.previousLineCount = newLineCount;
  }

  _fullRedraw(lines) {
    this.bufferParts.push(CURSOR_HOME);

    const len = lines.length;
    for (let i = 0; i < len; i++) {
      if (i > 0) this.bufferParts.push('\n');
      this.bufferParts.push(ERASE_LINE, lines[i]);
    }

    this.bufferParts.push(CLEAR_BELOW);
  }

  _incrementalUpdate(newLines, prevLines, changedCount) {
    const newLen = newLines.length;
    const prevLen = prevLines.length;
    const maxLines = Math.max(newLen, prevLen);

    // Too many changes - full redraw faster
    if (changedCount > maxLines * 0.7) {
      this._fullRedraw(newLines);
      return;
    }

    // Update only changed lines
    for (let i = 0; i < maxLines; i++) {
      const newLine = newLines[i];
      const prevLine = prevLines[i];

      if (i >= newLen) {
        this.bufferParts.push(LogUpdate.cursorTo(i), ERASE_LINE);
      } else if (newLine !== prevLine) {
        this.bufferParts.push(LogUpdate.cursorTo(i), ERASE_LINE, newLine);
      }
    }

    if (newLen < prevLen) {
      this.bufferParts.push(LogUpdate.cursorTo(newLen), CLEAR_BELOW);
    }
  }

  /**
   * Force a full redraw on next render by clearing previous state
   */
  clear() {
    this.previousLines = [];
    this.previousLineCount = 0;
    this.previousContent = '';
  }

  /**
   * Clean up - show cursor
   */
  done() {
    this.stream.write(SHOW_CURSOR);
    this.clear();
  }
}
