// src/composables/useParentSize.js
import { inject } from 'vue';
import { VUETTY_WIDTH_CONTEXT_KEY, VUETTY_HEIGHT_CONTEXT_KEY } from '@core/vuettyKeys.js';

/**
 * Space offered by the closest container (Box, Tabs...) to its content.
 *
 * Containers provide a function, so that reading the size in a render function
 * makes the component follow it.
 *
 * @param {Function} [fallback] - Size to use outside of any container
 * @returns {Function} () => number|null
 */
export function useParentWidth(fallback) {
  return useParentSize(VUETTY_WIDTH_CONTEXT_KEY, fallback);
}

/**
 * Same as useParentWidth(), for the height
 */
export function useParentHeight(fallback) {
  return useParentSize(VUETTY_HEIGHT_CONTEXT_KEY, fallback);
}

function useParentSize(key, fallback = () => null) {
  const context = inject(key, null);
  return typeof context === 'function' ? context : () => context ?? fallback();
}
