// src/composables/useNavigableList.js
import { ref, computed, watch, inject, onUnmounted } from 'vue';
import { VUETTY_INPUT_MANAGER_KEY, VUETTY_INSTANCE_KEY } from '@core/vuettyKeys.js';
import {
  KEY_UP,
  KEY_DOWN,
  KEY_LEFT,
  KEY_RIGHT,
  KEY_ENTER,
  KEY_HOME,
  KEY_END,
  KEY_PAGEUP,
  KEY_PAGEDOWN,
  isPrintable
} from '@utils/keyParser.js';

/**
 * Composable for navigable list behavior
 * Provides keyboard navigation, selection, and focus management
 * for list-based components
 *
 * @param {Object} options - Configuration options
 * @param {import('vue').ComputedRef<Array>} options.items
 *   - Computed ref to normalized items array [{value, label, disabled}]
 * @param {Function} options.emit - Event emission function
 * @param {string} options.componentId - Unique component identifier
 * @param {import('vue').ComputedRef<*>} options.modelValue - Computed ref to selected value(s)
 * @param {import('vue').ComputedRef<boolean>} options.disabled - Computed ref for disabled state
 * @param {import('vue').ComputedRef<number>} [options.height]
 *   - Computed ref to viewport height (default: every item is visible)
 * @param {import('vue').ComputedRef<boolean>} [options.multiple] - Multi-selection mode
 * @param {import('vue').ComputedRef<boolean>} [options.horizontal]
 *   - Navigate with left/right instead of up/down and page up/down
 * @param {'follow'|'initial'|'never'} [options.highlightSelected='follow']
 *   - When the highlight moves to the selected item: whenever the selection
 *   changes, only on creation, or never
 * @param {boolean} [options.typeToJump=true] - Jump to an item by typing its first letter
 * @param {Function} [options.onSelect] - Called with (item, index) after a selection
 * @param {Function} [options.onClick] - Called with the mouse event once focused by a click
 * @returns {Object} Navigation API and state
 */
export function useNavigableList(options) {
  const {
    items,
    modelValue,
    emit,
    componentId,
    disabled,
    multiple,
    horizontal,
    highlightSelected = 'follow',
    typeToJump = true,
    onSelect,
    onClick
  } = options;
  const height = options.height ?? computed(() => items.value.length);

  // Inject dependencies
  const inputManager = inject(VUETTY_INPUT_MANAGER_KEY, null);
  const vuettyInstance = inject(VUETTY_INSTANCE_KEY, null);

  // Internal state
  const highlightedIndex = ref(0);
  const scrollOffset = ref(0);

  // Computed: find selected index based on modelValue
  const selectedIndex = computed(() => {
    const currentItems = items.value;
    const currentValue = modelValue.value;

    if (currentValue === null || currentValue === undefined) {
      return -1;
    }

    // In multi-selection with array, return first selection
    if (multiple?.value && Array.isArray(currentValue) && currentValue.length > 0) {
      return currentItems.findIndex(item => currentValue.includes(item.value));
    }

    return currentItems.findIndex(item => item.value === currentValue);
  });

  // Computed: find all selected indices in multi-selection
  const selectedIndices = computed(() => {
    if (!multiple?.value) {
      return [];
    }

    const currentItems = items.value;
    const currentValue = modelValue.value;

    if (!Array.isArray(currentValue)) {
      return [];
    }

    return currentItems
      .map((item, index) => currentValue.includes(item.value) ? index : -1)
      .filter(index => index !== -1);
  });

  // Computed: check if this component has focus (reactive)
  const isFocused = computed(() => {
    return inputManager && inputManager.isFocused(componentId);
  });

  /**
   * Update scroll offset to keep highlighted element visible
   */
  function updateScrollOffset() {
    const currentHeight = height.value;
    const currentIndex = highlightedIndex.value;
    const itemsCount = items.value.length;

    // Ensure scrollOffset doesn't exceed valid range
    // maxScrollOffset ensures full viewport (no empty lines at the end)
    const maxScrollOffset = Math.max(0, itemsCount - currentHeight);

    if (currentIndex < scrollOffset.value) {
      scrollOffset.value = currentIndex;
    } else if (currentIndex > scrollOffset.value + currentHeight - 1) {
      scrollOffset.value = Math.min(currentIndex - currentHeight + 1, maxScrollOffset);
    }

    // Clamp scrollOffset to valid range
    if (scrollOffset.value > maxScrollOffset) {
      scrollOffset.value = maxScrollOffset;
    }
    if (scrollOffset.value < 0) {
      scrollOffset.value = 0;
    }
  }

  /**
   * Move highlight up
   */
  function moveUp() {
    const currentItems = items.value;

    if (highlightedIndex.value > 0) {
      const startIndex = highlightedIndex.value;
      highlightedIndex.value--;

      // Skip disabled items
      while (highlightedIndex.value > 0 && currentItems[highlightedIndex.value]?.disabled) {
        highlightedIndex.value--;
      }

      // If we land on a disabled item (first disabled item), revert
      if (currentItems[highlightedIndex.value]?.disabled) {
        highlightedIndex.value = startIndex;
        return;
      }

      updateScrollOffset();
    }
  }

  /**
   * Move highlight down
   */
  function moveDown() {
    const currentItems = items.value;

    if (highlightedIndex.value < currentItems.length - 1) {
      const startIndex = highlightedIndex.value;
      highlightedIndex.value++;

      // Skip disabled items
      while (
        highlightedIndex.value < currentItems.length - 1 &&
        currentItems[highlightedIndex.value]?.disabled
      ) {
        highlightedIndex.value++;
      }

      // If we land on a disabled item (last disabled item), revert
      if (currentItems[highlightedIndex.value]?.disabled) {
        highlightedIndex.value = startIndex;
        return;
      }

      updateScrollOffset();
    }
  }

  /**
   * Select highlighted item
   */
  function selectHighlighted() {
    const currentItems = items.value;
    const item = currentItems[highlightedIndex.value];

    if (!item || item.disabled) {
      return;
    }

    if (multiple?.value) {
      // Multi-selection mode: toggle selection
      const currentValue = Array.isArray(modelValue.value) ? modelValue.value : [];
      const itemValue = item.value;

      let newValue;
      if (currentValue.includes(itemValue)) {
        // Remove from selection
        newValue = currentValue.filter(v => v !== itemValue);
      } else {
        // Add to selection
        newValue = [...currentValue, itemValue];
      }

      emit('update:modelValue', newValue);
      emit('change', newValue);
    } else {
      // Single selection mode
      emit('update:modelValue', item.value);
      emit('change', item.value);
    }

    onSelect?.(item, highlightedIndex.value);
  }

  /**
   * Jump to first item
   */
  function jumpToFirst() {
    const currentItems = items.value;
    const firstEnabled = currentItems.findIndex(item => !item?.disabled);
    highlightedIndex.value = firstEnabled >= 0 ? firstEnabled : 0;

    // Show the disabled items above the highlight, as far as they fit
    scrollOffset.value = 0;
    updateScrollOffset();
  }

  /**
   * Jump to last item
   */
  function jumpToLast() {
    const currentItems = items.value;
    let lastEnabled = currentItems.length - 1;

    // Skip disabled items at the end
    while (lastEnabled >= 0 && currentItems[lastEnabled]?.disabled) {
      lastEnabled--;
    }

    // Guard against empty lists and all-disabled lists
    highlightedIndex.value = lastEnabled >= 0 ? lastEnabled : Math.max(0, currentItems.length - 1);

    updateScrollOffset();
  }

  /**
   * Text matched by type-to-jump: the displayed one (label is optional)
   */
  function getSearchLabel(item) {
    return String(item.label || (item.value ?? '')).toLowerCase();
  }

  /**
   * Jump to the next item whose label starts with a character
   * @returns {boolean} Whether there is one
   */
  function jumpByChar(char) {
    const currentItems = items.value;
    const lowerChar = char.toLowerCase();
    const count = currentItems.length;

    // From the next item to the end, then from the beginning to the current one
    for (let step = 1; step <= count; step++) {
      const index = (highlightedIndex.value + step) % count;
      const item = currentItems[index];

      if (!item.disabled && getSearchLabel(item).startsWith(lowerChar)) {
        highlightedIndex.value = index;
        updateScrollOffset();
        return true;
      }
    }

    return false;
  }

  /**
   * Run the action bound to a key
   * @returns {boolean} Whether the key did (or could have done) something
   */
  function processKey(parsedKey) {
    const { key, char } = parsedKey;
    const isHorizontal = horizontal?.value ?? false;

    if (key === (isHorizontal ? KEY_LEFT : KEY_UP)) {
      moveUp();
    } else if (key === (isHorizontal ? KEY_RIGHT : KEY_DOWN)) {
      moveDown();
    } else if (key === KEY_HOME) {
      jumpToFirst();
    } else if (key === KEY_END) {
      jumpToLast();
    } else if (key === KEY_PAGEUP && !isHorizontal) {
      for (let i = 0; i < height.value; i++) moveUp();
    } else if (key === KEY_PAGEDOWN && !isHorizontal) {
      for (let i = 0; i < height.value; i++) moveDown();
    } else if (key === KEY_ENTER || char === ' ') {
      selectHighlighted();
    } else if (typeToJump && isPrintable(parsedKey)) {
      return jumpByChar(char);
    } else {
      return false;
    }

    return true;
  }

  /**
   * Key handler
   * @returns {boolean} Whether the key was consumed
   */
  function handleKey(parsedKey) {
    return !disabled.value && processKey(parsedKey);
  }

  /**
   * Mouse click handler - focus on click
   */
  function handleClick(mouseEvent) {
    if (disabled.value || mouseEvent?.action?.startsWith('wheel')) return;
    inputManager?.focus(componentId);
    onClick?.(mouseEvent);
  }

  /**
   * Register component with input manager
   */
  function registerComponent() {
    if (inputManager) {
      inputManager.registerComponent(componentId, handleKey, {
        disabled: disabled.value
      });
    }

    if (vuettyInstance) {
      vuettyInstance.registerClickHandler(componentId, handleClick);
    }
  }

  /**
   * Unregister component from input manager
   */
  function unregisterComponent() {
    if (inputManager) {
      inputManager.unregisterComponent(componentId);
    }
    if (vuettyInstance) {
      vuettyInstance.unregisterClickHandler(componentId);
    }
  }

  // Watch focus state to emit events
  watch(isFocused, (newVal, oldVal) => {
    if (newVal && !oldVal) {
      emit('focus');
    } else if (!newVal && oldVal) {
      emit('blur');
    }
  });

  // Watch items changes to reset highlight if needed
  watch(items, () => {
    const currentItems = items.value;
    if (
      highlightedIndex.value >= currentItems.length ||
      highlightedIndex.value < 0
    ) {
      highlightedIndex.value = Math.max(0, currentItems.length - 1);
    }
    if (currentItems[highlightedIndex.value]?.disabled) {
      const firstEnabled = currentItems.findIndex(item => !item?.disabled);
      if (firstEnabled >= 0) highlightedIndex.value = firstEnabled;
    }
    updateScrollOffset();
  });

  // Watch height changes to recalculate offset
  watch(height, () => {
    updateScrollOffset();
  });

  // Watch modelValue changes to synchronize highlight
  watch(modelValue, () => {
    // In multi-selection, don't auto-highlight on change
    if (highlightSelected !== 'follow' || multiple?.value) {
      return;
    }

    const newSelectedIndex = selectedIndex.value;
    if (newSelectedIndex >= 0 && newSelectedIndex !== highlightedIndex.value) {
      highlightedIndex.value = newSelectedIndex;
      updateScrollOffset();
    }
  });

  // Watch disabled prop
  watch(disabled, (newVal) => {
    if (inputManager) {
      inputManager.setComponentDisabled(componentId, newVal);
    }
  });

  // Initialize: if there's a modelValue, highlight it
  if (highlightSelected !== 'never' && selectedIndex.value >= 0) {
    highlightedIndex.value = selectedIndex.value;
    updateScrollOffset();
  } else {
    // Otherwise, highlight first non-disabled item
    jumpToFirst();
  }

  // Register component immediately
  registerComponent();

  // Cleanup on unmount
  onUnmounted(() => {
    unregisterComponent();
  });

  return {
    // State
    highlightedIndex,
    scrollOffset,
    selectedIndex,
    selectedIndices,
    isFocused,

    // Navigation methods
    moveUp,
    moveDown,
    jumpToFirst,
    jumpToLast,
    jumpByChar,
    selectHighlighted,
    updateScrollOffset,

    // Handlers
    handleKey,
    handleClick,

    // Lifecycle
    registerComponent,
    unregisterComponent
  };
}
