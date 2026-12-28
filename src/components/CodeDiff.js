// src/components/CodeDiff.js
import { h } from 'vue';
import { diffLines } from 'diff';
import { highlight } from 'cli-highlight';
import { boxProps } from '@core/layoutProps.js';
import { useParentWidth } from '@composables/useParentSize.js';
import { useComponentTheme } from '@composables/useComponentTheme.js';
import { preserveBackground, getAnsiBgCode, getChalkColor } from '@utils/colorUtils.js';
import { truncateWithAnsi, getSpaces, padLabelToWidth } from '@utils/renderUtils.js';
import { LRUCache } from '@infra/lruCache.js';
import { cacheRegistry } from '@infra/cacheRegistry.js';
import { getCacheConfig } from '@infra/cacheConfig.js';
import { resolveDimension } from '@utils/dimensions.js';
import { RenderHandler, renderHandlerRegistry } from '@core/renderHandlers.js';
import { renderBox } from './Box.js';

// Columns of ' | ' between both sides, and default size of the code of a side when the width is unknown
const SIDE_SEPARATOR_WIDTH = 3;
const DEFAULT_SIDE_CODE_WIDTH = 40;

// Highlighted lines, shared by all instances: they only depend on the code and the language
const highlightCache = new LRUCache(() => getCacheConfig().components.codeDiff.highlight);

/**
 * Clear the highlighted lines
 */
export function clearCodeDiffCache() {
  highlightCache.clear();
}

cacheRegistry.register({ name: 'codeDiff', clear: clearCodeDiffCache, stats: () => ({ size: highlightCache.size, maxSize: highlightCache.maxSize }) });

/**
 * CodeDiff component
 * Displays diff between two code snippets with syntax highlighting
 * Supports inline (unified) and side-by-side display modes
 */
export default {
  name: 'CodeDiff',
  props: {
    // Core diff inputs
    oldCode: { type: String, default: '' },
    newCode: { type: String, default: '' },

    // Display mode
    mode: {
      type: String,
      default: 'inline',
      validator: val => ['inline', 'side-by-side'].includes(val)
    },

    // Language for syntax highlighting
    language: { type: String, default: 'text' },

    // Show/hide line numbers
    showLineNumbers: { type: Boolean, default: true },

    // Context lines (lines to show around changes)
    context: { type: Number, default: 3 },

    // Show all lines (ignores context setting)
    showAll: { type: Boolean, default: false },

    // Color props
    addedColor: { type: String, default: null },
    removedColor: { type: String, default: null },
    unchangedColor: { type: String, default: null },
    addedBg: { type: String, default: null },
    removedBg: { type: String, default: null },
    lineNumberColor: { type: String, default: null },

    // Code block styling
    codeBg: { type: String, default: null },

    // Border styling
    border: { type: Boolean, default: true },

    // Include common layout props
    ...boxProps,
    padding: { type: Number, default: 1 }
  },

  setup(props) {
    const getParentWidth = useParentWidth();
    const { theme, themed } = useComponentTheme('codeDiff', props);

    // Cache for diff computation
    let lastOldCode = '';
    let lastNewCode = '';
    let cachedDiff = null;

    /**
     * Compute diff between old and new code with caching
     */
    function computeDiff(oldCode, newCode) {
      if (oldCode === lastOldCode && newCode === lastNewCode && cachedDiff) {
        return cachedDiff;
      }
      lastOldCode = oldCode;
      lastNewCode = newCode;
      cachedDiff = diffLines(oldCode, newCode);
      return cachedDiff;
    }

    /**
     * Get effective width for content
     */
    function getEffectiveWidth() {
      const contextWidth = getParentWidth();

      return resolveDimension(props.width, contextWidth) ?? (contextWidth > 0 ? contextWidth : null);
    }

    return () => {
      const colors = {
        addedColor: themed('addedColor', theme?.success ?? '#4ecca3'),
        removedColor: themed('removedColor', theme?.danger ?? '#d64d64'),
        unchangedColor: themed('unchangedColor', theme?.foreground ?? '#e6e8f0'),
        addedBg: themed('addedBg', '#1a2f1a'),
        removedBg: themed('removedBg', '#2f1a1a'),
        lineNumberColor: themed('lineNumberColor', '#4a4f6a'),
        codeBg: themed('codeBg', theme?.components?.markdown?.codeBg ?? '#1a1a24'),
        borderColor: themed('borderColor', '#4a4f6a')
      };

      const diff = computeDiff(props.oldCode || '', props.newCode || '');
      const effectiveWidth = getEffectiveWidth();

      const contentWidth = effectiveWidth !== null
        ? Math.max(1, effectiveWidth - getHorizontalOverhead(props))
        : null;

      // Build enhanced props for render handler
      // Note: We need to explicitly copy props
      // since Vue's proxy doesn't spread properly
      const enhancedProps = {
        // Core props
        oldCode: props.oldCode,
        newCode: props.newCode,
        mode: props.mode,
        language: props.language,
        showLineNumbers: props.showLineNumbers,
        context: props.context,
        showAll: props.showAll,
        border: props.border,
        padding: props.padding,
        paddingLeft: props.paddingLeft,
        paddingRight: props.paddingRight,
        paddingTop: props.paddingTop,
        paddingBottom: props.paddingBottom,
        width: props.width,
        ...colors,
        // Internal props
        _diff: diff,
        _contentWidth: contentWidth
      };

      return h('codediff', enhancedProps);
    };
  }
};

/**
 * Columns taken by the border and the horizontal padding
 */
function getHorizontalOverhead({ border, padding, paddingLeft, paddingRight }) {
  return (border ? 2 : 0) + (paddingLeft ?? padding ?? 0) + (paddingRight ?? padding ?? 0);
}

/**
 * Apply syntax highlighting to a line of code
 * @param {string} line - Line of code
 * @param {string} language - Programming language
 * @returns {string} Highlighted line with ANSI codes
 */
function highlightLine(line, language) {
  if (!line || language === 'text') return line;

  const cacheKey = `${language}:${line}`;
  const cached = highlightCache.get(cacheKey);
  if (cached !== null) return cached;

  // Remove trailing newline for highlighting
  let highlighted = line.replace(/\n$/, '');
  try {
    highlighted = highlight(highlighted, {
      language: language,
      ignoreIllegals: true
    });
  } catch {
    // Unknown language: keep the plain text
  }

  highlightCache.set(cacheKey, highlighted);
  return highlighted;
}

/**
 * Build line number string with padding
 * @param {number|null} num - Line number or null for empty
 * @param {number} width - Width to pad to
 * @returns {string} Padded line number
 */
function formatLineNumber(num, width) {
  if (num === null) return getSpaces(width);
  return String(num).padStart(width, ' ');
}

/**
 * Render handler for CodeDiff component
 */
class CodeDiffRenderHandler extends RenderHandler {
  render(ctx) {
    const { props } = ctx;

    // Prefer the width computed by the layout over the one known at setup time
    const outerWidth = ctx.getEffectiveWidth?.() ?? null;
    const contentWidth = outerWidth !== null
      ? Math.max(1, outerWidth - getHorizontalOverhead(props))
      : props._contentWidth ?? null;

    const content = this.renderDiff(props, contentWidth);
    if (!content) return '';

    return renderBox(content, {
      border: props.border ?? false,
      color: props.borderColor,
      padding: props.padding ?? 0,
      paddingLeft: props.paddingLeft,
      paddingRight: props.paddingRight,
      paddingTop: props.paddingTop,
      paddingBottom: props.paddingBottom,
      width: contentWidth === null ? null : contentWidth + getHorizontalOverhead(props)
    });
  }

  /**
   * Render the diff itself, one line of code per output line: lines wider than
   * contentWidth are truncated (null: unlimited)
   */
  renderDiff(props, contentWidth) {
    const fit = (line) => contentWidth === null ? line : truncateWithAnsi(line, contentWidth);

    // Get diff data from props
    const diff = props._diff || [];

    if (diff.length === 0) {
      return '';
    }

    // Collect all lines with metadata in a single pass
    const lines = [];
    let oldLineNum = 1;
    let newLineNum = 1;
    const allLines = [];
    for (const part of diff) {
      const partLines = part.value.split('\n');
      const hasTrailing = partLines[partLines.length - 1] === '';
      const lineCount = hasTrailing ? partLines.length - 1 : partLines.length;

      for (let i = 0; i < lineCount; i++) {
        // Tabs have no fixed width in a terminal
        const line = partLines[i].replace(/\t/g, '    ');
        let type = 'unchanged';
        let oldNum = null;
        let newNum = null;

        if (part.removed) {
          type = 'removed';
          oldNum = oldLineNum++;
        } else if (part.added) {
          type = 'added';
          newNum = newLineNum++;
        } else {
          oldNum = oldLineNum++;
          newNum = newLineNum++;
        }

        allLines.push({ line, type, oldNum, newNum });
      }
    }

    const oldNumWidth = String(Math.max(oldLineNum - 1, 1)).length;
    const newNumWidth = String(Math.max(newLineNum - 1, 1)).length;

    // Get chalk colors
    const lineNumChalk = getChalkColor(props.lineNumberColor);
    const codeStyles = {
      added: { marker: getChalkColor(props.addedColor).bold('+ '), bgCode: getAnsiBgCode(props.addedBg) },
      removed: { marker: getChalkColor(props.removedColor).bold('- '), bgCode: getAnsiBgCode(props.removedBg) }
    };

    // Render based on mode
    if (props.mode === 'side-by-side') {
      return renderSideBySideOutput(
        allLines,
        props,
        oldNumWidth,
        newNumWidth,
        codeStyles,
        lineNumChalk,
        contentWidth
      );
    }

    // Inline mode
    for (const entry of selectVisibleLines(allLines.length, i => allLines[i].type !== 'unchanged', props)) {
      if (entry.hiddenCount) {
        lines.push(fit(lineNumChalk(formatHiddenLines(entry.hiddenCount))));
        continue;
      }

      const { line, type, oldNum, newNum } = allLines[entry.index];
      let output = '';

      // Line numbers
      if (props.showLineNumbers) {
        const oldNumStr = formatLineNumber(oldNum, oldNumWidth);
        const newNumStr = formatLineNumber(newNum, newNumWidth);
        output += lineNumChalk(`${oldNumStr} ${newNumStr} `);
      }

      output += renderCode({ line, type }, props.language, codeStyles);
      lines.push(fit(output));
    }

    return lines.join('\n');
  }
}

/**
 * Render a line of code after its marker, over the background of its type
 */
function renderCode({ line, type }, language, codeStyles) {
  const code = highlightLine(line, language);
  const style = codeStyles[type];
  if (!style) return '  ' + code;

  const { marker, bgCode } = style;
  return marker + (bgCode ? bgCode + preserveBackground(code, bgCode) + '\x1b[0m' : code);
}

/**
 * Select the lines to display: all of them, or the changes with their context
 *
 * @param {number} count - Number of lines
 * @param {Function} isChanged - (index) => boolean
 * @param {Object} props - showAll and context (negative: unlimited)
 * @returns {Array<{ index: number } | { hiddenCount: number }>} Lines in order,
 *   with the number of lines hidden between two of them
 */
function selectVisibleLines(count, isChanged, { showAll, context }) {
  const entries = [];
  const limited = !showAll && context >= 0;
  let nextIndex = 0;

  const show = (index) => {
    if (entries.length > 0 && index > nextIndex) entries.push({ hiddenCount: index - nextIndex });
    entries.push({ index });
    nextIndex = index + 1;
  };

  for (let i = 0; i < count; i++) {
    if (!limited) {
      show(i);
    } else if (isChanged(i)) {
      const end = Math.min(count - 1, i + context);
      for (let j = Math.max(nextIndex, i - context); j <= end; j++) show(j);
    }
  }

  return entries;
}

function formatHiddenLines(count) {
  return `@@ ${count} line${count > 1 ? 's' : ''} hidden @@`;
}

/**
 * Render side-by-side output
 */
function renderSideBySideOutput(
  allLines,
  props,
  oldNumWidth,
  newNumWidth,
  codeStyles,
  lineNumChalk,
  contentWidth
) {
  const gutterWidth = (props.showLineNumbers ? Math.max(oldNumWidth, newNumWidth) + 1 : 0) + 2;
  const sideWidth = contentWidth === null
    ? gutterWidth + DEFAULT_SIDE_CODE_WIDTH
    : Math.max(1, Math.floor((contentWidth - SIDE_SEPARATOR_WIDTH) / 2));
  const leftLines = [];
  const rightLines = [];
  let oldLineNum = 1;
  let newLineNum = 1;

  // Build parallel arrays
  let i = 0;
  while (i < allLines.length) {
    const item = allLines[i];

    if (item.type === 'removed') {
      // Check if next item is added (modification)
      if (i + 1 < allLines.length && allLines[i + 1].type === 'added') {
        leftLines.push({ ...item, num: oldLineNum++ });
        rightLines.push({ ...allLines[i + 1], num: newLineNum++ });
        i += 2;
        continue;
      }
      leftLines.push({ ...item, num: oldLineNum++ });
      rightLines.push({ line: '', type: 'empty', num: null });
    } else if (item.type === 'added') {
      leftLines.push({ line: '', type: 'empty', num: null });
      rightLines.push({ ...item, num: newLineNum++ });
    } else {
      leftLines.push({ line: item.line, type: 'unchanged', num: oldLineNum++ });
      rightLines.push({ line: item.line, type: 'unchanged', num: newLineNum++ });
    }
    i++;
  }

  const isChanged = (index) => leftLines[index].type !== 'unchanged' || rightLines[index].type !== 'unchanged';
  const outputLines = [];

  const renderSide = (item, numWidth) => {
    const lineNumber = props.showLineNumbers
      ? lineNumChalk(formatLineNumber(item.num, numWidth) + ' ')
      : '';
    return lineNumber + renderCode(item, props.language, codeStyles);
  };

  for (const { index, hiddenCount } of selectVisibleLines(leftLines.length, isChanged, props)) {
    if (hiddenCount) {
      const separator = lineNumChalk(formatHiddenLines(hiddenCount));
      outputLines.push(contentWidth === null ? separator : truncateWithAnsi(separator, contentWidth));
      continue;
    }

    const left = padLabelToWidth(renderSide(leftLines[index], oldNumWidth), sideWidth);
    const right = renderSide(rightLines[index], newNumWidth);

    const assembled = left + lineNumChalk(' | ') + (contentWidth === null ? right : truncateWithAnsi(right, sideWidth));
    outputLines.push(contentWidth === null ? assembled : truncateWithAnsi(assembled, contentWidth));
  }

  return outputLines.join('\n');
}

// Register render handler
renderHandlerRegistry.register('codediff', new CodeDiffRenderHandler());
