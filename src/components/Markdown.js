// src/components/Markdown.js
import { h } from 'vue';
import { marked } from 'marked';
import TextBox from './TextBox.js';
import Box from './Box.js';
import Divider from './Divider.js';
import Newline from './Newline.js';
import Table from './Table.js';
import Row from './Row.js';
import { useParentWidth } from '@composables/useParentSize.js';
import { useComponentTheme } from '@composables/useComponentTheme.js';
import { resolveDimension } from '@utils/dimensions.js';
import { boxProps } from '@core/layoutProps.js';
import {
  renderInlineTokens,
  flattenInlineTokensToString,
  renderList,
  renderCodeBlock,
  renderTable,
  renderBlockquote,
  renderParagraphWithStyles
} from '@utils/markdownRenderer.js';
import { getCacheConfig } from '@infra/cacheConfig.js';
import { cacheRegistry } from '@infra/cacheRegistry.js';

/**
 * LRU Cache for parsed markdown tokens (not vnodes)
 * Caching tokens instead of vnodes avoids retaining Vue component references
 */
class MarkdownTokenCache {
  /**
   * @param {Function} getLimits - Return { tokens: max documents, maxTokens: max
   *   tokens overall }, read on every insertion
   */
  constructor(getLimits) {
    this.getLimits = getLimits;
    this.cache = new Map();
    this.totalTokens = 0;
  }

  _countTokens(tokens) {
    if (!Array.isArray(tokens)) return 0;
    let count = tokens.length;
    for (const token of tokens) {
      if (token.tokens) count += this._countTokens(token.tokens);
      if (token.items) {
        for (const item of token.items) {
          if (item.tokens) count += this._countTokens(item.tokens);
        }
      }
    }
    return count;
  }

  get(key) {
    const entry = this.cache.get(key);
    if (!entry) return null;
    // Move to end (LRU)
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.tokens;
  }

  set(key, tokens) {
    // Remove old entry if exists
    const existing = this.cache.get(key);
    if (existing) {
      this.totalTokens -= existing.count;
      this.cache.delete(key);
    }

    const count = this._countTokens(tokens);
    const { tokens: maxSize, maxTokens } = this.getLimits();
    // A non-positive capacity means "no caching"
    if (!(maxSize > 0) || !(maxTokens > 0)) {
      this.clear();
      return;
    }
    if (count > maxTokens) return;

    // Evict if over token limit
    while (this.totalTokens + count > maxTokens && this.cache.size > 0) {
      const firstKey = this.cache.keys().next().value;
      const firstEntry = this.cache.get(firstKey);
      this.totalTokens -= firstEntry.count;
      this.cache.delete(firstKey);
    }

    // Evict if over size limit
    while (this.cache.size >= maxSize) {
      const firstKey = this.cache.keys().next().value;
      const firstEntry = this.cache.get(firstKey);
      this.totalTokens -= firstEntry.count;
      this.cache.delete(firstKey);
    }

    this.cache.set(key, { tokens, count });
    this.totalTokens += count;
  }

  clear() {
    this.cache.clear();
    this.totalTokens = 0;
  }

  get size() {
    return this.cache.size;
  }
}

// Shared by all Markdown instances: parsing only depends on the content
const tokenCache = new MarkdownTokenCache(() => getCacheConfig().components.markdown);

/**
 * Clear all Markdown caches - call periodically or on unmount
 */
export function clearMarkdownCaches() {
  tokenCache.clear();
}

/**
 * Get cache statistics for Markdown component
 */
export function getMarkdownCacheStats() {
  return {
    tokenCacheSize: tokenCache.size,
    tokenCacheTotalTokens: tokenCache.totalTokens
  };
}

cacheRegistry.register({ name: 'markdownTokens', clear: clearMarkdownCaches, stats: getMarkdownCacheStats });

/**
 * Markdown component - Renders markdown content in terminal
 */
export default {
  name: 'Markdown',
  props: {
    content: { type: String, default: '' },

    // Heading colors
    h1Color: { type: String, default: null },
    h2Color: { type: String, default: null },
    h3Color: { type: String, default: null },
    h4Color: { type: String, default: null },
    h5Color: { type: String, default: null },
    h6Color: { type: String, default: null },

    // Code styling
    codeColor: { type: String, default: null },
    codeBg: { type: String, default: null },

    // Link styling
    linkColor: { type: String, default: null },

    // Text emphasis
    emphasisColor: { type: String, default: null },
    strongColor: { type: String, default: null },

    // Blockquote styling
    blockquoteColor: { type: String, default: null },
    blockquoteBorderColor: { type: String, default: null },

    // List styling
    listBulletColor: { type: String, default: null },
    listNumberColor: { type: String, default: null },

    // Horizontal rule
    hrColor: { type: String, default: null },
    hrChar: { type: String, default: '─' },
    hrLength: { type: Number, default: 60 },

    // Table styling
    tableHeaderColor: { type: String, default: null },
    tableBorderColor: { type: String, default: null },

    // Base text styling
    color: String,
    bg: String,
    bold: Boolean,
    italic: Boolean,
    dim: Boolean,

    // Include common layout props (padding, margin, dimensions)
    ...boxProps,
    // Override defaults for Markdown
    padding: { type: Number, default: 0 }
  },

  setup(props) {
    const components = { TextBox, Box, Divider, Newline, Table, Row };
    const getParentWidth = useParentWidth();
    const { themed, themedOrNone } = useComponentTheme('markdown', props);

    // Track last rendered state to avoid unnecessary re-parsing
    let lastContent = '';
    let cachedTokens = null;

    /**
     * Get effective width for content
     * Priority: explicit prop > parent context > null
     */
    function getEffectiveWidth() {
      const contextWidth = getParentWidth();

      return resolveDimension(props.width, contextWidth) ?? (contextWidth > 0 ? contextWidth : null);
    }

    /**
     * Get content width (accounting for Markdown's own padding)
     */
    function getContentWidth() {
      const effectiveWidth = getEffectiveWidth();
      if (effectiveWidth === null) return null;

      const paddingWidth = props.padding * 2;
      return Math.max(0, effectiveWidth - paddingWidth);
    }

    /**
     * Render a single markdown token to vnodes
     * Called fresh each render - vnodes are not cached
     */
    function renderToken(token, components, props, renderTokenFn, contentWidth) {
      const { TextBox, Divider, Newline } = components;
      const elements = [];

      switch (token.type) {
        case 'heading': {
          const prefix = '#'.repeat(token.depth) + ' ';
          const headingColor = props[`h${token.depth}Color`];
          // Inherit background from props (which includes theme.background)
          elements.push(
            h(TextBox, { bold: true, color: headingColor, bg: props.bg }, {
              default: () => [prefix, ...renderInlineTokens(token.tokens, components, props)]
            })
          );
          elements.push(h(Newline));
          break;
        }

        case 'paragraph': {
          const hasComplexStyling = token.tokens && token.tokens.some(t =>
            t.type === 'strong' || t.type === 'em' || t.type === 'codespan'
          );

          if (!hasComplexStyling && token.tokens) {
            const text = flattenInlineTokensToString(token.tokens);
            // Inherit background from props
            elements.push(h(TextBox, { bg: props.bg }, { default: () => text }));
          } else {
            elements.push(...renderParagraphWithStyles(token, components, props, contentWidth));
          }
          break;
        }

        case 'code': {
          elements.push(...renderCodeBlock(token, components, props));
          elements.push(h(Newline));
          break;
        }

        case 'blockquote': {
          elements.push(renderBlockquote(token, components, props, renderTokenFn));
          elements.push(h(Newline));
          break;
        }

        case 'list': {
          elements.push(...renderList(token, components, props, 0, contentWidth));
          break;
        }

        case 'table': {
          elements.push(renderTable(token, components, props));
          elements.push(h(Newline));
          break;
        }

        case 'hr': {
          const hrLength = contentWidth || props.hrLength;
          elements.push(
            h(Divider, { char: props.hrChar, length: hrLength, color: props.hrColor })
          );
          elements.push(h(Newline));
          break;
        }

        case 'html': {
          elements.push(h(TextBox, { dim: true }, { default: () => token.text }));
          elements.push(h(Newline));
          break;
        }

        case 'space': {
          elements.push(h(Newline));
          break;
        }

        default: {
          if (token.raw) {
            elements.push(h(TextBox, {}, { default: () => token.raw }));
            elements.push(h(Newline));
          }
          break;
        }
      }

      return elements;
    }

    /**
     * Parse markdown content to tokens (cacheable)
     */
    function parseToTokens(content) {
      if (!content || content.trim() === '') {
        return [];
      }

      // Keyed by the content itself: the cache is shared, so a hash collision
      // would display another instance's document
      const cached = tokenCache.get(content);
      if (cached) {
        return cached;
      }

      try {
        const tokens = marked.lexer(content);
        tokenCache.set(content, tokens);
        return tokens;
      } catch (error) {
        console.error('Markdown parse error:', error);
        return [];
      }
    }

    /**
     * Render tokens to vnodes (not cached - created fresh each render)
     */
    function renderTokensToVnodes(tokens, contentWidth, effectiveBg, effectiveProps) {
      if (!tokens || tokens.length === 0) {
        return [h(TextBox, { bg: effectiveBg }, { default: () => '' })];
      }

      // Create enriched props with effective background
      const enrichedProps = { ...effectiveProps, bg: effectiveBg };

      const elements = [];
      for (const token of tokens) {
        elements.push(...renderToken(token, components, enrichedProps, renderToken, contentWidth));
      }

      // Remove trailing newlines
      while (elements.length > 0 && elements[elements.length - 1].type === Newline) {
        elements.pop();
      }

      return elements.length > 0 ? elements : [h(TextBox, { bg: effectiveBg }, { default: () => '' })];
    }

    // Render function
    return () => {
      const contentWidth = getContentWidth();
      const content = props.content || '';

      // Re-parse only if content changed (exact string comparison)
      if (content !== lastContent) {
        lastContent = content;
        cachedTokens = parseToTokens(content);
      }

      const effectiveProps = {
        ...props,
        color: themed('color'),
        bg: themedOrNone('bg'),
        h1Color: themed('h1Color', 'cyan'),
        h2Color: themed('h2Color', 'cyan'),
        h3Color: themed('h3Color', 'blue'),
        h4Color: themed('h4Color', 'blue'),
        h5Color: themed('h5Color', 'blue'),
        h6Color: themed('h6Color', 'blue'),
        codeColor: themed('codeColor', 'yellow'),
        codeBg: themed('codeBg', '#1a1a24'),
        linkColor: themed('linkColor', 'blue'),
        emphasisColor: themed('emphasisColor', 'white'),
        strongColor: themed('strongColor', 'white'),
        blockquoteColor: themed('blockquoteColor', 'gray'),
        blockquoteBorderColor: themed('blockquoteBorderColor', 'gray'),
        listBulletColor: themed('listBulletColor', 'green'),
        listNumberColor: themed('listNumberColor', 'green'),
        hrColor: themed('hrColor', 'gray'),
        tableHeaderColor: themed('tableHeaderColor', 'cyan'),
        tableBorderColor: themed('tableBorderColor', 'white')
      };

      // Only use explicit bg or markdown bg, don't fallback to theme.background
      // This allows terminal's native background (OSC 11) to show through
      const effectiveBg = effectiveProps.bg;

      // Always re-render vnodes (they're cheap, caching them causes leaks)
      const elements = renderTokensToVnodes(cachedTokens, contentWidth, effectiveBg, effectiveProps);

      const boxProps = {
        padding: effectiveProps.padding,
        width: getEffectiveWidth() ?? props.width ?? null,
        color: effectiveProps.color,
        bg: effectiveBg,
        bold: effectiveProps.bold,
        italic: effectiveProps.italic,
        dim: effectiveProps.dim,
        border: false
      };

      return h(Box, boxProps, {
        default: () => elements
      });
    };
  }
};
