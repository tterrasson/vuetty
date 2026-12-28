// src/components/TextBox.js
import { h, inject, watch } from 'vue';
import { applyStyles, wrapText, measureText, getSpaces, countLines } from '@utils/renderUtils.js';
import { VUETTY_VIEWPORT_STATE_KEY } from '@core/vuettyKeys.js';
import { useParentWidth } from '@composables/useParentSize.js';
import { useComponentTheme } from '@composables/useComponentTheme.js';
import { useAnimationLoop } from '@composables/useAnimationLoop.js';
import { boxProps } from '@core/layoutProps.js';
import { RenderHandler, renderHandlerRegistry } from '@core/renderHandlers.js';
import { renderChildrenCached } from '@core/memoization.js';
import { effectRegistry } from '@effects/effectRegistry.js';

/**
 * TextBox component - Styled text
 */
export default {
  name: 'TextBox',
  props: {
    color: String,
    bg: String,
    bold: Boolean,
    italic: Boolean,
    underline: Boolean,
    dim: Boolean,
    // Effect props
    effect: {
      type: String,
      default: null
    },
    effectProps: {
      type: Object,
      default: null
    },
    animated: {
      type: Boolean,
      default: false
    },
    animationInterval: {
      type: Number,
      default: null
    },
    // Include box props (padding, margin, dimensions, flex item props)
    ...boxProps
  },
  setup(props, { slots }) {
    const viewportState = inject(VUETTY_VIEWPORT_STATE_KEY, null);
    const getParentWidth = useParentWidth();
    const { theme, themedOrNone } = useComponentTheme('textBox', props);

    // Frames of animated effects
    const animation = useAnimationLoop(
      () => props.animationInterval || effectRegistry.get(props.effect)?.defaultInterval
    );

    // Start over whenever the effect changes
    watch(
      [() => props.effect, () => props.animated, () => props.effectProps],
      ([effect, animated]) => {
        animation.stop();
        if (effect && animated && effectRegistry.get(effect)?.animated) animation.start();
      },
      { immediate: true }
    );

    watch(() => props.animationInterval, () => {
      if (animation.isRunning()) animation.restart();
    });

    return () => {
      const children = slots.default ? slots.default() : [];

      const injectedWidth = getParentWidth();

      const enhancedProps = {
        color: props.color !== undefined ? props.color : theme?.foreground,
        // No fallback to theme.background: the terminal's own background (OSC 11) shows through
        bg: themedOrNone('bg'),
        bold: props.bold,
        italic: props.italic,
        underline: props.underline,
        dim: props.dim,
        width: props.width,
        padding: props.padding,
        paddingLeft: props.paddingLeft,
        paddingRight: props.paddingRight,
        paddingTop: props.paddingTop,
        paddingBottom: props.paddingBottom,
        effect: props.effect,
        effectProps: props.effectProps,
        _injectedWidth: injectedWidth,
        _viewportVersion: viewportState ? viewportState.version : 0
      };

      // The frame makes Vue detect a change on each step of an animated effect
      if (props.effect && props.animated) {
        enhancedProps._effectFrame = animation.frame.value;
      }

      return h('textbox', enhancedProps, children);
    };
  }
};

/**
 * Render text with styling and optional wrapping
 */
export function renderText(content, props) {
  if (!content) return '';

  const {
    _injectedWidth,
    _effectFrame = 0,
    width,
    paddingTop,
    paddingBottom,
    paddingLeft,
    paddingRight,
    padding = 0,
    effect,
    effectProps
  } = props || {};

  // Calculate effective padding for each side
  const effectivePaddingLeft = paddingLeft !== undefined && paddingLeft !== null ? paddingLeft : padding;
  const effectivePaddingRight = paddingRight !== undefined && paddingRight !== null ? paddingRight : padding;
  const effectivePaddingTop = paddingTop !== undefined && paddingTop !== null ? paddingTop : padding;
  const effectivePaddingBottom = paddingBottom !== undefined && paddingBottom !== null ? paddingBottom : padding;

  // Determine effective width for wrapping
  const effectiveWidth = width != null ? width : _injectedWidth;

  let result = content;

  // Apply width wrapping if needed
  if (effectiveWidth && effectiveWidth > 0) {
    // Adjust width for horizontal padding
    const contentWidth = Math.max(0, effectiveWidth - effectivePaddingLeft - effectivePaddingRight);
    result = wrapText(result, contentWidth);
  }

  // Apply effect OR styles (effects handle their own coloring)
  if (effect && effectRegistry.has(effect)) {
    const effectDef = effectRegistry.get(effect);
    result = effectDef.fn(result, effectProps || {}, _effectFrame);
  } else {
    // Apply styles only if no effect
    result = applyStyles(result, props || {});
  }

  // Apply horizontal padding to each line
  if (effectivePaddingLeft > 0 || effectivePaddingRight > 0) {
    const lines = result.split('\n');
    const leftPad = getSpaces(effectivePaddingLeft);
    const paddedLines = lines.map(line => {
      const visualWidth = measureText(line);
      const widthDiff = effectiveWidth
        ? Math.max(0, effectiveWidth - effectivePaddingLeft - effectivePaddingRight - visualWidth)
        : 0;
      const rightPadWidth = effectivePaddingRight + widthDiff;
      const rightPad = getSpaces(rightPadWidth);
      return leftPad + line + rightPad;
    });
    result = paddedLines.join('\n');
  }

  // Apply vertical padding
  if (effectivePaddingTop > 0 || effectivePaddingBottom > 0) {
    const lines = result.split('\n');
    const emptyLineWidth = effectiveWidth || (lines.length > 0 ? measureText(lines[0]) : 0);
    const emptyLine = getSpaces(emptyLineWidth);

    // Add top padding lines
    for (let i = 0; i < effectivePaddingTop; i++) {
      lines.unshift(emptyLine);
    }

    // Add bottom padding lines
    for (let i = 0; i < effectivePaddingBottom; i++) {
      lines.push(emptyLine);
    }

    result = lines.join('\n');
  }

  return result;
}

/**
 * Render handler for textbox
 */
class TextBoxRenderHandler extends RenderHandler {
  render(ctx) {
    let childrenOutput = ctx.text;

    if (!childrenOutput) {
      let innerYOffset = 0;
      childrenOutput = renderChildrenCached(ctx.node, (child) => {
        const childOut = ctx.renderChild(child, {
          yOffset: innerYOffset
        });
        innerYOffset += countLines(childOut);
        return childOut;
      });
    }

    return renderText(childrenOutput, ctx.getSizedProps());
  }
}

renderHandlerRegistry.register('textbox', new TextBoxRenderHandler());