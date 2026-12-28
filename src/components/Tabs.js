// src/components/Tabs.js
import { h, inject, computed, provide } from 'vue';
import {
  VUETTY_INSTANCE_KEY,
  VUETTY_VIEWPORT_STATE_KEY,
  VUETTY_WIDTH_CONTEXT_KEY,
  VUETTY_HEIGHT_CONTEXT_KEY
} from '@core/vuettyKeys.js';
import { useParentWidth, useParentHeight } from '@composables/useParentSize.js';
import { useComponentTheme } from '@composables/useComponentTheme.js';
import chalk from 'chalk';
import { measureText, getSpaces, countLines } from '@utils/renderUtils.js';
import { getChalkColor } from '@utils/colorUtils.js';
import { resolveDimension } from '@utils/dimensions.js';
import { boxProps } from '@core/layoutProps.js';
import { useNavigableList } from '@composables/useNavigableList.js';
import { renderBox } from './Box.js';
import { normalizeOption } from './optionList.js';
import { resolveHintText } from './renderHelpers.js';
import { RenderHandler, renderHandlerRegistry } from '@core/renderHandlers.js';

let tabsIdCounter = 0;

/**
 * Tabs component - Tab navigation with panels
 */
export default {
  name: 'Tabs',
  props: {
    // Include common layout props (padding, margin, dimensions)
    ...boxProps,

    // v-model - active tab value
    modelValue: {
      type: [String, Number],
      default: null
    },

    // Tab definitions
    tabs: {
      type: Array,
      required: true,
      default: () => []
    },

    // Display
    width: {
      type: [Number, String],
      default: undefined
    },

    // State
    disabled: {
      type: Boolean,
      default: false
    },

    // Styling
    color: String,
    bg: String,
    focusColor: {
      type: String,
      default: null
    },
    activeColor: {
      type: String,
      default: null
    },
    highlightColor: {
      type: String,
      default: null
    },

    // Panel styling
    panelBorder: {
      type: Boolean,
      default: true
    },
    panelBorderStyle: {
      type: String,
      default: 'rounded'
    },
    panelPadding: {
      type: Number,
      default: 1
    },

    // Hint
    hint: {
      type: [String, Boolean],
      default: 'default'
    }
  },

  emits: ['update:modelValue', 'change', 'focus', 'blur'],

  setup(props, { emit, slots }) {
    // Inject dependencies
    const vuettyInstance = inject(VUETTY_INSTANCE_KEY, null);
    const viewportState = inject(VUETTY_VIEWPORT_STATE_KEY, null);
    const getParentWidth = useParentWidth();
    const getParentHeight = useParentHeight();
    const { themeValue, themed, themedOrNone } = useComponentTheme('tabs', props);

    // Generate unique component ID
    const componentId = `tabs-${++tabsIdCounter}`;

    // Normalize tabs
    const normalizedTabs = computed(() => (props.tabs || []).map(normalizeOption));

    // Find active tab index based on modelValue
    const activeIndex = computed(() => {
      if (props.modelValue === null || props.modelValue === undefined) {
        // Default to first non-disabled tab
        const firstEnabled = normalizedTabs.value.findIndex(tab => !tab.disabled);
        return firstEnabled >= 0 ? firstEnabled : 0;
      }
      const idx = normalizedTabs.value.findIndex(tab => tab.value === props.modelValue);
      return idx >= 0 ? idx : 0;
    });

    const navigation = useNavigableList({
      items: normalizedTabs,
      modelValue: computed(() => props.modelValue),
      emit,
      componentId,
      disabled: computed(() => props.disabled),
      horizontal: computed(() => true),
      highlightSelected: 'initial',
      onClick: selectClickedTab
    });

    // Provide width context to children (panel content)
    provide(VUETTY_WIDTH_CONTEXT_KEY, () => {
      const injectedWidth = getParentWidth();

      const width = resolveDimension(props.width, injectedWidth) ?? injectedWidth;
      if (width !== undefined && width !== null) {
        // Account for panel border and padding (padding is only applied inside a bordered panel)
        const borderWidth = props.panelBorder ? 2 : 0;
        const paddingWidth = props.panelBorder ? props.panelPadding * 2 : 0;
        return Math.max(0, width - borderWidth - paddingWidth);
      }

      return null;
    });

    // Provide height context to children
    provide(VUETTY_HEIGHT_CONTEXT_KEY, () => {
      const injectedHeight = getParentHeight();

      if (injectedHeight !== undefined && injectedHeight !== null) {
        // Account for tab bar (2 lines) + panel border + padding
        const tabBarHeight = 2;
        const borderHeight = props.panelBorder ? 2 : 0;
        const paddingHeight = props.panelBorder ? props.panelPadding * 2 : 0;
        return Math.max(0, injectedHeight - tabBarHeight - borderHeight - paddingHeight);
      }

      return null;
    });

    /**
     * Select the tab under the pointer
     */
    function selectClickedTab(mouseEvent) {
      // Only handle left clicks (not their release)
      if (mouseEvent.action !== 'left_click') {
        return;
      }

      // Get component position from clickMap
      if (!vuettyInstance || !vuettyInstance.clickMap) {
        return;
      }

      const region = vuettyInstance.clickMap.regions.find(r => r.componentId === componentId);
      if (!region) {
        return;
      }

      // Calculate local coordinates
      // mouseEvent.x/y are 1-indexed terminal coords
      // region.x is 0-indexed, region.screenY is 0-indexed viewport-relative
      const localX = (mouseEvent.x - 1) - region.x;
      const localY = (mouseEvent.y - 1) - region.screenY;

      // Check if click is on the tab bar (first line, localY === 0)
      if (localY !== 0) {
        return;
      }

      // Calculate which tab was clicked based on x position
      let currentX = 0;
      const separatorWidth = 3; // ' │ '

      for (let i = 0; i < normalizedTabs.value.length; i++) {
        const tab = normalizedTabs.value[i];
        const tabLabel = ` ${tab.label} `;
        const tabWidth = measureText(tabLabel);

        // Check if click is within this tab's bounds
        if (localX >= currentX && localX < currentX + tabWidth) {
          // Found the clicked tab
          if (!tab.disabled) {
            navigation.highlightedIndex.value = i;
            navigation.selectHighlighted();
          }
          return;
        }

        currentX += tabWidth + separatorWidth;
      }
    }

    // Render
    return () => {
      const injectedWidth = getParentWidth();

      // Get slot content with active tab value
      const activeTabValue = normalizedTabs.value[activeIndex.value]?.value;
      const slotContent = slots.default ? slots.default({ activeTab: activeTabValue }) : [];

      return h('tabs', {
        ...props,
        _componentId: componentId,
        _clickable: true,
        tabs: normalizedTabs.value,
        highlightedIndex: navigation.highlightedIndex.value,
        activeIndex: activeIndex.value,
        isFocused: navigation.isFocused.value,
        focusColor: themed('focusColor', 'cyan'),
        activeColor: themed('activeColor', 'green'),
        highlightColor: themed('highlightColor', 'yellow'),
        color: themedOrNone('color', themeValue('focusColor')),
        _injectedWidth: injectedWidth,
        _viewportVersion: viewportState ? viewportState.version : 0
      }, slotContent);
    };
  }
};

/**
 * Render function for Tabs component
 */
export function renderTabs(props, panelContent = '') {
  const {
    tabs = [],
    highlightedIndex = 0,
    activeIndex = 0,
    isFocused = false,
    disabled = false,
    focusColor = 'cyan',
    activeColor = 'green',
    highlightColor = 'yellow',
    panelBorder = true,
    panelBorderStyle = 'rounded',
    panelPadding = 1,
    width,
    _injectedWidth,
    hint = 'default',
    color
  } = props;

  let output = '';

  // --- Render Tab Bar ---
  const tabItems = [];
  const tabWidths = [];

  for (let i = 0; i < tabs.length; i++) {
    const tab = tabs[i];
    const isActive = i === activeIndex;
    const isHighlighted = isFocused && i === highlightedIndex;

    let tabLabel = ` ${tab.label} `;
    const labelWidth = measureText(tabLabel);
    tabWidths.push(labelWidth);

    // Apply styling
    if (tab.disabled) {
      tabLabel = chalk.dim(tabLabel);
    } else if (isHighlighted && !disabled) {
      tabLabel = getChalkColor(highlightColor).bold.inverse(tabLabel);
    } else if (isActive) {
      tabLabel = getChalkColor(activeColor).bold(tabLabel);
    }

    tabItems.push(tabLabel);
  }

  // Join tabs with separator
  const separator = chalk.dim(' │ ');
  const tabBar = tabItems.join(separator);
  output += tabBar + '\n';

  // Build underline for active tab indication
  const underlineParts = [];
  for (let i = 0; i < tabs.length; i++) {
    const labelWidth = tabWidths[i];
    if (i === activeIndex) {
      underlineParts.push(getChalkColor(activeColor)('─'.repeat(labelWidth)));
    } else {
      underlineParts.push(getSpaces(labelWidth));
    }
  }
  // Account for separators (3 chars each: space + bar + space)
  const separatorWidth = 3;
  const underline = underlineParts.join(getSpaces(separatorWidth));
  output += underline + '\n';

  // --- Render Panel ---
  if (panelContent) {
    const effectiveWidth = width || _injectedWidth;
    const borderColor = isFocused && !disabled ? focusColor : (color || undefined);

    if (panelBorder) {
      output += renderBox(panelContent, {
        border: true,
        borderStyle: panelBorderStyle,
        color: borderColor,
        padding: panelPadding,
        width: effectiveWidth,
        bold: isFocused && !disabled
      });
    } else {
      output += panelContent;
    }
  }

  // --- Hint Text ---
  if (isFocused && !disabled) {
    const hintText = resolveHintText(
      hint,
      '\u2190\u2192 Navigate tabs \u2022 Enter to select \u2022 Tab to next field'
    );

    if (hintText) {
      output += '\n' + chalk.dim(hintText);
    }
  }

  return output;
}

/**
 * Render handler for tabs
 */
class TabsRenderHandler extends RenderHandler {
  render(ctx) {
    const { absX } = ctx;

    // Render children (panel content)
    let panelContent = '';
    if (ctx.children.length > 0) {
      // The panel is not part of the layout: its border and padding come on top of it
      const { panelBorder = true, panelPadding = 1 } = ctx.props;
      const panelOffset = panelBorder ? 1 + panelPadding : 0;
      let yOffset = 2 + panelOffset; // Account for tab bar (2 lines)
      const childOutputs = [];

      for (const child of ctx.children) {
        if (child.type === 'comment') continue;

        const childOut = ctx.renderChild(child, {
          parentAbsX: absX + panelOffset,
          yOffset: yOffset,
          inRow: false
        });

        if (childOut) {
          childOutputs.push(childOut);
          yOffset += countLines(childOut);
        }
      }

      panelContent = childOutputs.join('\n');
    } else {
      panelContent = ctx.text;
    }

    return renderTabs(ctx.getSizedProps(), panelContent);
  }
}

renderHandlerRegistry.register('tabs', new TabsRenderHandler());
