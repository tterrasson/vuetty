// src/composables/useComponentTheme.js
import { inject } from 'vue';
import { VUETTY_THEME_KEY } from '@core/vuettyKeys.js';

/**
 * Resolve the styling props of a component: the prop, else the value of the
 * theme for this component, else a fallback.
 * Call the resolvers in the render function to follow theme changes.
 *
 * @param {string} component - Key of the component in theme.components
 * @param {Object} props - Props of the component
 * @returns {{ theme: Object|null, themeValue: Function, themed: Function, themedOrNone: Function }}
 */
export function useComponentTheme(component, props) {
  const theme = inject(VUETTY_THEME_KEY, null);

  /** Value of the theme, ignoring the props */
  const themeValue = (name) => theme?.components?.[component]?.[name];

  /** An empty prop (undefined, null or '') is not set */
  const themed = (name, fallback) => props[name] || themeValue(name) || fallback;

  /** For the props where an explicit null means "none", like a background */
  const themedOrNone = (name, fallback) =>
    props[name] !== undefined ? props[name] : (themeValue(name) ?? fallback);

  return { theme, themeValue, themed, themedOrNone };
}
