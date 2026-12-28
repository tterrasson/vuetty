// src/components/Spinner.js
import { h, watch } from 'vue';
import { applyStyles, getSpaces } from '@utils/renderUtils.js';
import { useComponentTheme } from '@composables/useComponentTheme.js';
import { useAnimationLoop } from '@composables/useAnimationLoop.js';
import { boxProps } from '@core/layoutProps.js';
import { RenderHandler, renderHandlerRegistry } from '@core/renderHandlers.js';

/**
 * Spinner frame sets for different animation types
 */
export const SPINNER_FRAMES = {
  dots: ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'],
  line: ['-', '\\', '|', '/'],
  arc: ['◐', '◓', '◑', '◒'],
  arrow: ['▹', '▸', '▹', '▸'],
  bounce: ['⠁', '⠈', '⠐', '⠠', '⢀', '⡀', '⠄', '⠂'],
  clock: ['🕐', '🕑', '🕒', '🕓', '🕔', '🕕', '🕖', '🕗', '🕘', '🕙', '🕚', '🕛'],
  box: ['▖', '▘', '▝', '▗']
};

function getFrames(type) {
  return SPINNER_FRAMES[type] || SPINNER_FRAMES.dots;
}

/**
 * Spinner component - Self-animating loading indicator with v-model support
 */
export default {
  name: 'Spinner',
  props: {
    type: {
      type: String,
      default: 'dots',
      validator: (value) => Object.keys(SPINNER_FRAMES).includes(value)
    },
    modelValue: {
      type: Boolean,
      default: true
    },
    interval: {
      type: Number,
      default: 100,
      validator: (value) => value > 0
    },
    label: {
      type: String,
      default: ''
    },
    labelPosition: {
      type: String,
      default: 'right',
      validator: (value) => ['left', 'right'].includes(value)
    },
    color: String,
    bold: Boolean,
    italic: Boolean,
    underline: Boolean,
    dim: Boolean,
    // Include common layout props (padding, margin, dimensions)
    ...boxProps
  },
  setup(props) {
    const { themed } = useComponentTheme('spinner', props);
    const animation = useAnimationLoop(() => props.interval);

    // Watch modelValue to control animation
    watch(
      () => props.modelValue,
      (isActive) => {
        isActive ? animation.start() : animation.stop();
      },
      { immediate: true }
    );

    // Start over with the new frames or interval
    watch([() => props.type, () => props.interval], () => {
      if (animation.isRunning()) animation.restart();
    });

    return () => {
      return h('spinner', {
        ...props,
        color: themed('color'),
        frame: animation.frame.value % getFrames(props.type).length
      });
    };
  }
};

/**
 * Render a spinner
 */
export function renderSpinner(props) {
  const {
    type = 'dots',
    frame = 0,
    label = '',
    labelPosition = 'right',
    padding = 0,
    paddingTop,
    paddingBottom,
    paddingLeft,
    paddingRight
  } = props;

  // Calculate effective padding for each side
  const effectivePaddingTop = paddingTop ?? padding ?? 0;
  const effectivePaddingBottom = paddingBottom ?? padding ?? 0;
  const effectivePaddingLeft = paddingLeft ?? padding ?? 0;
  const effectivePaddingRight = paddingRight ?? padding ?? 0;

  const frames = getFrames(type);
  const spinnerChar = frames[frame % frames.length];

  const parts = labelPosition === 'left'
    ? [label, label ? ' ' : '', spinnerChar]
    : [spinnerChar, label ? ' ' : '', label];

  // Build content with horizontal padding
  const leftPad = getSpaces(effectivePaddingLeft);
  const rightPad = getSpaces(effectivePaddingRight);
  const content = leftPad + applyStyles(parts.join(''), props) + rightPad;

  // Build output with vertical padding
  const lines = [];

  // Top padding
  for (let i = 0; i < effectivePaddingTop; i++) {
    lines.push('');
  }

  // Content
  lines.push(content);

  // Bottom padding
  for (let i = 0; i < effectivePaddingBottom; i++) {
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Render handler for spinner
 */
class SpinnerRenderHandler extends RenderHandler {
  render(ctx) {
    return renderSpinner(ctx.props);
  }
}

renderHandlerRegistry.register('spinner', new SpinnerRenderHandler());
