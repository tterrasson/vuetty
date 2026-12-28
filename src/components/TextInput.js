// src/components/TextInput.js
import { inject, onUnmounted, watch, computed, reactive, h } from 'vue';
import chalk from 'chalk';
import { VUETTY_INPUT_MANAGER_KEY, VUETTY_INSTANCE_KEY, VUETTY_VIEWPORT_STATE_KEY } from '@core/vuettyKeys.js';
import { useParentWidth } from '@composables/useParentSize.js';
import { useComponentTheme } from '@composables/useComponentTheme.js';
import {
  KEY_LEFT,
  KEY_RIGHT,
  KEY_BACKSPACE,
  KEY_DELETE,
  KEY_ENTER,
  KEY_HOME,
  KEY_END,
  KEY_CTRL_A,
  KEY_CTRL_E,
  KEY_CTRL_D,
  KEY_UP,
  KEY_DOWN,
  KEY_CTRL_ENTER,
  isPrintable
} from '@utils/keyParser.js';
import { getChalkColor, getAnsiBgCode, preserveBackground } from '@utils/colorUtils.js';
import { measureText, getSpaces, padLabelToWidth } from '@utils/renderUtils.js';
import { nextGrapheme, previousGrapheme, snapToGrapheme, graphemes } from '@utils/graphemes.js';
import { resolveDimension } from '@utils/dimensions.js';
import { boxProps } from '@core/layoutProps.js';
import { RenderHandler, renderHandlerRegistry } from '@core/renderHandlers.js';
import { resolveHintText } from './renderHelpers.js';

// Counter-based ID instead of Math.random()
let componentIdCounter = 0;

// Pool for visual lines arrays
const visualLinesPool = [];
const MAX_POOL_SIZE = 5;

function getVisualLinesArray() {
  return visualLinesPool.pop() || [];
}

function releaseVisualLinesArray(arr) {
  arr.length = 0;
  if (visualLinesPool.length < MAX_POOL_SIZE) {
    visualLinesPool.push(arr);
  }
}

// Pre-computed border characters
const BORDER = {
  topLeft: '┌',
  topRight: '┐',
  bottomLeft: '└',
  bottomRight: '┘',
  horizontal: '─',
  vertical: '│'
};

const PASTE_LONG_THRESHOLD_DEFAULT = 80;

// Set for faster ctrl code lookup
const ALLOWED_CTRL_CODES = new Set([
  0x01, // Ctrl+A
  0x05, // Ctrl+E
  0x04, // Ctrl+D
  0x0b, // Ctrl+K
  0x17, // Ctrl+W
  0x0d, // Ctrl+Enter (CR)
  0x0a  // Ctrl+Enter (LF)
]);

/**
 * TextInput component
 * Counter ID, cached colors, pooled arrays
 */
export default {
  name: 'TextInput',
  props: {
    modelValue: { type: String, default: '' },
    multiline: { type: Boolean, default: false },
    rows: { type: Number, default: 3 },
    minRows: { type: Number, default: 1 },
    maxRows: { type: Number, default: undefined },
    autoResize: { type: Boolean, default: true },
    wrapLines: { type: Boolean, default: true },
    label: { type: String, default: '' },
    placeholder: { type: String, default: '' },
    hint: { type: [String, Boolean], default: 'default' },
    color: String,
    borderColor: String,
    bg: String,
    focusColor: { type: String, default: null },
    errorColor: { type: String, default: null },
    bold: Boolean,
    italic: Boolean,
    dim: Boolean,
    pattern: RegExp,
    required: Boolean,
    maxLength: Number,
    pasteLongThreshold: { type: Number, default: PASTE_LONG_THRESHOLD_DEFAULT },
    disabled: Boolean,
    readonly: Boolean,
    // Include common layout props (padding, margin, dimensions)
    ...boxProps
  },

  emits: ['update:modelValue', 'change', 'focus', 'blur', 'validate'],

  setup(props, { emit }) {
    const inputManager = inject(VUETTY_INPUT_MANAGER_KEY, null);
    const vuettyInstance = inject(VUETTY_INSTANCE_KEY, null);
    const { theme, themeValue, themed, themedOrNone } = useComponentTheme('textInput', props);
    const viewportState = inject(VUETTY_VIEWPORT_STATE_KEY, null);
    const getParentWidth = useParentWidth();
    const componentId = `textinput-${++componentIdCounter}`;

    const state = reactive({
      text: props.modelValue || '',
      cursor: (props.modelValue || '').length,
      scrollOffset: 0,
      validationError: null,
      isFocused: false
    });

    let lastEmittedValue = props.modelValue || '';

    let pasteCounter = 0;
    const pasteStore = new Map();

    function expandPasteTokens(text) {
      if (pasteStore.size === 0) return text;
      let result = text;
      for (const { content, placeholder } of pasteStore.values()) {
        if (result.includes(placeholder)) {
          result = result.split(placeholder).join(content);
        }
      }
      return result;
    }

    // Compute effective width for internal calculations (content width, not including borders)
    const getEffectiveWidth = () => {
      // Resolve injected width from layout context
      const injectedWidth = getParentWidth();

      // The width prop is the content width; other widths include both borders
      const fixedWidth = resolveDimension(props.width);
      if (fixedWidth !== undefined) return Math.max(1, fixedWidth);

      const outerWidth = resolveDimension(props.width, injectedWidth) ?? injectedWidth;
      return outerWidth === undefined || outerWidth === null ? 40 : Math.max(1, outerWidth - 2);
    };

    function emitUpdate() {
      const expanded = expandPasteTokens(state.text);
      if (expanded !== lastEmittedValue) {
        lastEmittedValue = expanded;
        emit('update:modelValue', expanded);
      }
    }

    function clampCursor() {
      if (state.cursor > state.text.length) {
        state.cursor = state.text.length;
      } else if (state.cursor < 0) {
        state.cursor = 0;
      }
    }

    function afterCursorMove() {
      clampCursor();
      updateScroll();
    }

    function afterEdit() {
      clampCursor();
      validate();
      updateScroll();
      emitUpdate();
    }

    const isFocused = computed(() => inputManager && inputManager.isFocused(componentId));

    watch(isFocused, (newVal) => {
      state.isFocused = newVal;
      if (newVal) emit('focus');
      else emit('blur');
    });

    function validate() {
      const errors = [];
      const val = state.text;

      if (props.required && !val.trim()) errors.push('Required');
      if (props.maxLength && val.length > props.maxLength) errors.push(`Max ${props.maxLength}`);
      if (props.pattern && !props.pattern.test(val)) errors.push('Invalid format');

      const valid = errors.length === 0;
      state.validationError = valid ? null : errors[0];
      emit('validate', { valid, errors });
      return valid;
    }

    function getCursorVisualPosition() {
      const effectiveWidth = getEffectiveWidth();
      const lines = wrapTextWithIndices(state.text, effectiveWidth);
      const position = locateCursor(lines, state.cursor, effectiveWidth);
      if (position) {
        const text = lines[position.row]?.text ?? '';
        return { row: position.row, col: measureText(text.slice(0, position.index)), visualLines: lines };
      }

      const lastLine = lines[lines.length - 1];
      return { row: lines.length - 1, col: measureText(lastLine.text), visualLines: lines };
    }

    function updateScroll() {
      const { row, visualLines } = getCursorVisualPosition();
      const totalRows = Math.max(visualLines.length, row + 1);

      let visibleRows = props.rows;
      if (props.autoResize) {
        visibleRows = Math.max(props.minRows, totalRows);
        if (props.maxRows) visibleRows = Math.min(visibleRows, props.maxRows);
      }

      if (row < state.scrollOffset) {
        state.scrollOffset = row;
      } else if (row >= state.scrollOffset + visibleRows) {
        state.scrollOffset = row - visibleRows + 1;
      }

      if (state.scrollOffset > 0) {
        const maxScroll = Math.max(0, totalRows - visibleRows);
        if (state.scrollOffset > maxScroll) {
          state.scrollOffset = maxScroll;
        }
      }

      releaseVisualLinesArray(visualLines);
    }

    function moveCursorVisual(delta) {
      const { row, col, visualLines } = getCursorVisualPosition();
      const targetRow = row + delta;

      if (targetRow >= 0 && targetRow < visualLines.length) {
        const targetLine = visualLines[targetRow];
        state.cursor = targetLine.startIndex + indexAtColumn(targetLine.text, col);
      }

      releaseVisualLinesArray(visualLines);
    }

    function handleKey(parsedKey) {
      if (props.disabled || props.readonly) return false;

      const { key, char } = parsedKey;
      const text = state.text;

      // Handle Ctrl sequences
      if (parsedKey.ctrl && char) {
        const code = char.charCodeAt(0);
        if (code < 32 && !ALLOWED_CTRL_CODES.has(code)) {
          return true;
        }
      }

      // Navigation
      if (key === KEY_LEFT) {
        state.cursor = previousGrapheme(text, state.cursor);
        afterCursorMove();
        return true;
      }
      if (key === KEY_RIGHT) {
        state.cursor = nextGrapheme(text, state.cursor);
        afterCursorMove();
        return true;
      }
      if (key === KEY_UP) {
        moveCursorVisual(-1);
        afterCursorMove();
        return true;
      }
      if (key === KEY_DOWN) {
        moveCursorVisual(1);
        afterCursorMove();
        return true;
      }
      if (key === KEY_HOME || key === KEY_CTRL_A) {
        if (state.cursor > 0) {
          const lastNewline = text.lastIndexOf('\n', state.cursor - 1);
          state.cursor = lastNewline === -1 ? 0 : lastNewline + 1;
        }
        afterCursorMove();
        return true;
      }
      if (key === KEY_END || key === KEY_CTRL_E) {
        const nextNewline = text.indexOf('\n', state.cursor);
        state.cursor = nextNewline === -1 ? text.length : nextNewline;
        afterCursorMove();
        return true;
      }

      // Editing
      if (key === KEY_BACKSPACE) {
        if (state.cursor > 0) {
          const pos = state.cursor;
          let deletedPaste = false;
          if (pasteStore.size > 0) {
            const before = text.slice(0, pos);
            for (const [id, { placeholder }] of pasteStore.entries()) {
              if (before.endsWith(placeholder)) {
                state.text = text.slice(0, pos - placeholder.length) + text.slice(pos);
                state.cursor -= placeholder.length;
                pasteStore.delete(id);
                deletedPaste = true;
                break;
              }
            }
          }
          if (!deletedPaste) {
            const start = previousGrapheme(text, pos);
            state.text = text.slice(0, start) + text.slice(pos);
            state.cursor = start;
          }
        }
        afterEdit();
        return true;
      }
      if (key === KEY_DELETE || key === KEY_CTRL_D) {
        if (state.cursor < text.length) {
          const pos = state.cursor;
          let deletedPaste = false;
          if (pasteStore.size > 0) {
            const after = text.slice(pos);
            for (const [id, { placeholder }] of pasteStore.entries()) {
              if (after.startsWith(placeholder)) {
                state.text = text.slice(0, pos) + text.slice(pos + placeholder.length);
                pasteStore.delete(id);
                deletedPaste = true;
                break;
              }
            }
          }
          if (!deletedPaste) {
            state.text = text.slice(0, pos) + text.slice(nextGrapheme(text, pos));
          }
        }
        afterEdit();
        return true;
      }
      if (key === KEY_ENTER) {
        if (props.multiline && parsedKey.shift) {
          const pos = state.cursor;
          state.text = text.slice(0, pos) + '\n' + text.slice(pos);
          state.cursor++;
        } else {
          emit('change', expandPasteTokens(state.text));
        }
        afterEdit();
        return true;
      }
      if (key === KEY_CTRL_ENTER) {
        emit('change', expandPasteTokens(state.text));
        afterEdit();
        return true;
      }
      if (isPrintable(parsedKey)) {
        if (props.maxLength && text.length + char.length > props.maxLength) return true;

        const pos = state.cursor;
        state.text = text.slice(0, pos) + char + text.slice(pos);
        state.cursor += char.length;
        afterEdit();
        return true;
      }

      return false;
    }

    function handlePaste(content) {
      if (props.disabled || props.readonly) return;

      const isLong = content.includes('\n') || content.length > props.pasteLongThreshold;

      if (!isLong) {
        const pos = state.cursor;
        let toInsert = content;
        if (props.maxLength) {
          const room = Math.max(0, props.maxLength - state.text.length);
          toInsert = toInsert.slice(0, snapToGrapheme(toInsert, room));
        }
        state.text = state.text.slice(0, pos) + toInsert + state.text.slice(pos);
        state.cursor += toInsert.length;
        afterEdit();
        return;
      }

      pasteCounter++;
      const id = pasteCounter;
      const lineCount = content.split('\n').length;
      const summary = lineCount > 1 ? `+${lineCount} lines` : `+${content.length} chars`;
      const placeholder = `[paste #${id} ${summary}]`;

      pasteStore.set(id, { content, placeholder });

      const pos = state.cursor;
      state.text = state.text.slice(0, pos) + placeholder + state.text.slice(pos);
      state.cursor += placeholder.length;
      afterEdit();
    }

    function handleClick(_mouseEvent) {
      if (props.disabled || props.readonly) return;
      inputManager?.focus(componentId);
    }

    inputManager?.registerComponent(componentId, handleKey, {
      disabled: props.disabled,
      pasteHandler: handlePaste
    });

    if (vuettyInstance) {
      vuettyInstance.registerClickHandler(componentId, handleClick);
    }

    onUnmounted(() => {
      if (inputManager) inputManager.unregisterComponent(componentId);
      if (vuettyInstance) vuettyInstance.unregisterClickHandler(componentId);
    });

    watch(() => props.disabled, (val) => {
      inputManager?.setComponentDisabled(componentId, val);
    });

    watch(() => props.modelValue, (newValue) => {
      const normalizedNew = newValue || '';
      if (normalizedNew !== expandPasteTokens(state.text)) {
        state.text = normalizedNew;
        state.cursor = snapToGrapheme(state.text, state.cursor);
        lastEmittedValue = normalizedNew;
        pasteStore.clear();
        validate();
        updateScroll();
      }
    }, { immediate: true });

    return () => {
      const injectedWidth = getParentWidth();

      const nodeProps = {
        multiline: props.multiline,
        rows: props.rows,
        minRows: props.minRows,
        maxRows: props.maxRows,
        autoResize: props.autoResize,
        wrapLines: props.wrapLines,
        label: props.label,
        placeholder: props.placeholder,
        hint: props.hint,
        color: themedOrNone('color'),
        borderColor: themedOrNone('borderColor', themeValue('color')),
        bg: themedOrNone('bg', theme?.background),
        focusColor: themed('focusColor', 'cyan'),
        errorColor: themed('errorColor', 'red'),
        bold: props.bold,
        italic: props.italic,
        dim: props.dim,
        disabled: props.disabled,
        readonly: props.readonly,
        _componentId: componentId,
        _clickable: true,
        text: state.text,
        cursor: state.cursor,
        scrollOffset: state.scrollOffset,
        isFocused: state.isFocused,
        validationError: state.validationError,
        _injectedWidth: injectedWidth,
        _viewportVersion: viewportState ? viewportState.version : 0,
        _themeVersion: theme?.version ?? 0
      };

      // Only pass width if explicitly set by user: render injects the layout width otherwise
      if (props.width !== undefined && props.width !== null) {
        nodeProps.width = props.width;
      }

      return h('textinput', nodeProps);
    };
  }
};

const ASCII_REGEX = /^[\x20-\x7e]*$/;

/**
 * Length (code units) of the longest prefix of `text` that fits in `width` columns
 */
function prefixFitting(text, width, isAsciiText) {
  if (isAsciiText) return Math.min(text.length, width);

  let columns = 0;
  for (const { segment, index } of graphemes(text)) {
    columns += measureText(segment);
    // Always take one character, even wider than the line, to make progress
    if (columns > width && index > 0) return index;
  }
  return text.length;
}

/**
 * Index of the character displayed at a column (end of the text when shorter)
 */
function indexAtColumn(text, column) {
  let columns = 0;
  for (const { segment, index } of graphemes(text)) {
    columns += measureText(segment);
    if (columns > column) return index;
  }
  return text.length;
}

/**
 * Helper: Split text into visual lines based on width (columns)
 */
function wrapTextWithIndices(text, width) {
  const visualLines = getVisualLinesArray();
  const maxWidth = width >= 1 ? Math.floor(width) : 1;

  let lineStart = 0;

  for (const line of text.split('\n')) {
    const isAsciiText = ASCII_REGEX.test(line);
    let offset = 0;

    do {
      const remaining = offset === 0 ? line : line.slice(offset);
      let length = prefixFitting(remaining, maxWidth, isAsciiText);

      // Break after the last space, unless the text ends or already breaks there
      if (length < remaining.length && remaining[length] !== ' ') {
        const lastSpace = remaining.lastIndexOf(' ', length - 1);
        if (lastSpace >= 0 && measureText(remaining.slice(0, lastSpace)) > maxWidth * 0.3) {
          length = lastSpace + 1;
        }
      }

      visualLines.push({
        text: remaining.slice(0, length),
        startIndex: lineStart + offset,
        endIndex: lineStart + offset + length
      });
      offset += length;
    } while (offset < line.length);

    lineStart += line.length + 1;
  }

  return visualLines;
}

/**
 * Find the visual line holding the cursor.
 * @returns {{ row: number, index: number }|null} index is relative to the line;
 *   row is one past the last line when the cursor sits after a full last line
 */
function locateCursor(visualLines, cursor, width) {
  for (let i = 0; i < visualLines.length; i++) {
    const line = visualLines[i];
    if (cursor < line.startIndex || cursor > line.endIndex) continue;

    if (cursor === line.endIndex && measureText(line.text) >= width) {
      if (i < visualLines.length - 1) continue;
      return { row: i + 1, index: 0 };
    }
    return { row: i, index: cursor - line.startIndex };
  }
  return null;
}

/**
 * Rendering Logic
 */
export function renderTextInput(props) {
  let {
    text = '',
    width,
    _injectedWidth,
    rows = 3,
    minRows = 1,
    maxRows,
    autoResize = false,
    cursor = 0,
    scrollOffset = 0,
    label = '',
    placeholder = '',
    isFocused = false,
    validationError = null,
    disabled = false,
    color,
    borderColor,
    bg,
    focusColor = 'cyan',
    errorColor = 'red',
    multiline = false,
    hint = 'default'
  } = props;

  if (text === null || text === undefined) text = '';
  else text = String(text);

  // Determine effective width: explicit width takes precedence, then injected, fallback to 40
  const effectiveWidth = width !== undefined && width !== null
    ? Math.max(1, width)
    : (_injectedWidth !== undefined && _injectedWidth !== null ? Math.max(1, _injectedWidth - 2) : 40);

  const lines = [];

  // 1. Label
  if (label) {
    const labelStyle = isFocused ? chalk.bold : (s => s);
    lines.push(labelStyle(label));
  }

  // 2. Border color: error > focus > user color > default
  let resolvedBorderColor = borderColor || 'white';
  if (validationError) resolvedBorderColor = errorColor;
  else if (isFocused) resolvedBorderColor = focusColor;

  // 3. Border style (foreground color only)
  const borderStyle = getChalkColor(resolvedBorderColor);

  // 4. Content style (foreground color only)
  const contentStyle = color ? getChalkColor(color) : chalk;

  // 5. Background ANSI code (no reset) for stable bg across resets
  const bgAnsi = getAnsiBgCode(bg);
  const bgStr = bgAnsi || '';
  const wrapBgLine = (line) => bgAnsi ? (bgStr + preserveBackground(line, bgAnsi) + '\x1b[0m') : line;

  // Top border
  lines.push(wrapBgLine(borderStyle(BORDER.topLeft + BORDER.horizontal.repeat(effectiveWidth) + BORDER.topRight)));

  // Content (Wrapped)
  const visualLines = wrapTextWithIndices(text, effectiveWidth);

  // Calculate cursor visual position
  const cursorPosition = locateCursor(visualLines, cursor, effectiveWidth);
  const cursorRow = cursorPosition ? cursorPosition.row : -1;

  // Calculate Effective Rows
  let effectiveRows = rows;
  if (autoResize) {
    let contentHeight = visualLines.length;
    if (cursorRow === visualLines.length) {
      contentHeight++;
    }

    effectiveRows = Math.max(minRows, contentHeight);
    if (maxRows) effectiveRows = Math.min(effectiveRows, maxRows);
  }

  // Viewport content
  const focusStyle = getChalkColor(focusColor);

  for (let i = 0; i < effectiveRows; i++) {
    const rowIndex = scrollOffset + i;

    let content = rowIndex < visualLines.length ? visualLines[rowIndex].text : '';
    const padding = getSpaces(Math.max(0, effectiveWidth - measureText(content)));
    const showPlaceholder = text.length === 0 && placeholder && rowIndex === 0;
    let innerContent;

    if (isFocused && !disabled && rowIndex === cursorRow) {
      const line = showPlaceholder ? padLabelToWidth(placeholder, effectiveWidth) : content + padding;
      const start = Math.min(cursorPosition.index, previousGrapheme(line, line.length));
      const end = nextGrapheme(line, start);
      const restStyle = showPlaceholder ? contentStyle.dim : contentStyle;

      innerContent = restStyle(line.slice(0, start)) +
        focusStyle.inverse(line.slice(start, end) || ' ') +
        restStyle(line.slice(end));
    } else if (showPlaceholder) {
      innerContent = contentStyle.dim(padLabelToWidth(placeholder, effectiveWidth));
    } else {
      innerContent = contentStyle(content + padding);
    }

    // Build full line with bg wrapper for uniform background
    lines.push(wrapBgLine(borderStyle(BORDER.vertical) + innerContent + borderStyle(BORDER.vertical)));
  }

  // Release the visual lines array back to pool
  releaseVisualLinesArray(visualLines);

  // Bottom border
  lines.push(
    wrapBgLine(
      borderStyle(
        BORDER.bottomLeft +
          BORDER.horizontal.repeat(effectiveWidth) +
          BORDER.bottomRight
      )
    )
  );

  // Validation / Hints
  if (validationError) {
    lines.push(getChalkColor(errorColor)('✗ ' + validationError));
  } else if (isFocused && !disabled) {
    const hintText = resolveHintText(
      hint,
      multiline ? 'Enter to submit, Shift+Enter for new line' : 'Enter to submit'
    );

    if (hintText) {
      lines.push(contentStyle.dim(hintText));
    }
  }

  return lines.join('\n');
}

/**
 * Render handler for textinput
 */
class TextInputRenderHandler extends RenderHandler {
  render(ctx) {
    const width = ctx.getEffectiveWidth();

    // The width prop is the content width; widths coming from the layout include
    // both borders
    const isContentWidth = ctx.imposedWidth === undefined && resolveDimension(ctx.props.width) !== undefined;
    const contentWidth = width === null || isContentWidth ? width : Math.max(1, width - 2);

    return renderTextInput(ctx.getSizedProps(contentWidth));
  }
}

renderHandlerRegistry.register('textinput', new TextInputRenderHandler());
