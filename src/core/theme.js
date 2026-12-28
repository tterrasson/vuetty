// src/core/theme.js

/**
 * Default theme configuration
 * Deep-blue colorscheme with deep-purple accents and desaturated orange highlights
 */
export const DEFAULT_THEME = {
  // Global colors
  background: '#0a0a0f',        // Deep black with subtle violet tint
  foreground: '#e6e8f0',        // Soft blue-gray text

  // Semantic color palette
  primary: '#3d5eff',           // Deep blue
  secondary: '#969ebd',         // Blue-gray
  success: '#4ecca3',           // Teal-green
  warning: '#c97945',           // Desaturated orange
  danger: '#d64d64',            // Deep red-pink
  info: '#5eb3d6',              // Sky blue

  // Component-specific defaults
  components: {
    box: {
      color: '#4a4f6a',         // Deep blue-gray border
      bg: null                    // No background - use terminal's OSC 11 background
    },
    textBox: {
      color: '#e6e8f0',
      bg: null                    // No background - use terminal's OSC 11 background
    },
    textInput: {
      color: '#e6e8f0',
      borderColor: '#3d5eff',
      bg: null,
      focusColor: '#7d5fff',     // Deep purple
      errorColor: '#d64d64'      // Deep red-pink
    },
    button: {
      variants: {
        primary: { bg: '#3d5eff', color: '#ffffff', bold: true },      // Deep blue
        secondary: { bg: '#5a617a', color: '#e6e8f0', bold: false },   // Blue-gray
        danger: { bg: '#d64d64', color: '#ffffff', bold: true },       // Deep red-pink
        warning: { bg: '#c97945', color: '#ffffff', bold: true },      // Desaturated orange
        info: { bg: '#5eb3d6', color: '#0a0a0f', bold: false },        // Sky blue
        success: { bg: '#4ecca3', color: '#0a0a0f', bold: true }       // Teal-green
      }
    },
    checkbox: {
      color: '#5a617a',          // Base text/border
      focusColor: '#7d5fff',     // Border when focused
      selectedColor: '#7d5fff',  // Checkmark color (renamed from checkedColor)
      highlightColor: '#c97945'  // Highlighted option
    },
    radiobox: {
      color: '#5a617a',          // Base text/border
      focusColor: '#7d5fff',     // Border when focused
      selectedColor: '#7d5fff',  // Selected radio
      highlightColor: '#c97945'  // Highlighted option
    },
    list: {
      color: '#e6e8f0',
      bg: null,
      highlightColor: '#7d5fff'  // Highlighted item marker
    },
    selectInput: {
      color: '#5a617a',          // Border color
      bg: null,
      focusColor: '#7d5fff',     // Border when focused
      selectedColor: '#4ecca3',  // Selected item indicator
      highlightColor: '#c97945'  // Current navigation position
    },
    table: {
      color: '#5a617a',          // Base border
      bg: null,
      focusColor: '#7d5fff',     // Border when focused
      selectedColor: '#4ecca3',  // Selected row
      highlightColor: '#c97945', // Highlighted row
      headerColor: '#e6e8f0',    // Header text
      stripedColor: '#0a0a0f'    // Striped row background
    },
    progressBar: {
      color: '#4ecca3',          // Filled portion
      emptyColor: '#4a4f6a',     // Empty portion
      percentageColor: '#e6e8f0' // Percentage text
    },
    spinner: {
      color: '#7d5fff'           // Spinner character color
    },
    tabs: {
      focusColor: '#7d5fff',
      activeColor: '#4ecca3',
      highlightColor: '#c97945'
    },
    markdown: {
      color: '#e6e8f0',
      bg: null,
      h1Color: '#5eb3d6',
      h2Color: '#5eb3d6',
      h3Color: '#3d5eff',
      h4Color: '#3d5eff',
      h5Color: '#3d5eff',
      h6Color: '#3d5eff',
      codeColor: '#c97945',
      codeBg: '#1a1a24',
      linkColor: '#3d5eff',
      emphasisColor: '#e6e8f0',
      strongColor: '#e6e8f0',
      blockquoteColor: '#4a4f6a',
      blockquoteBorderColor: '#4a4f6a',
      listBulletColor: '#4ecca3',
      listNumberColor: '#4ecca3',
      hrColor: '#4a4f6a',
      tableHeaderColor: '#e6e8f0',
      tableBorderColor: '#4a4f6a'
    },
    tree: {
      focusColor: '#7d5fff',
      selectedColor: '#4ecca3',
      highlightColor: '#c97945'
    },
    codeDiff: {
      addedColor: '#4ecca3',        // success - teal-green
      removedColor: '#d64d64',      // danger - deep red-pink
      unchangedColor: '#e6e8f0',    // foreground
      addedBg: '#1a2f1a',           // subtle green background
      removedBg: '#2f1a1a',         // subtle red background
      lineNumberColor: '#4a4f6a',   // dim blue-gray
      codeBg: '#1a1a24',            // same as markdown.codeBg
      borderColor: '#4a4f6a'        // same as box border
    }
  }
};

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Deep copy a theme, so that mutating the copy never affects the original
 */
export function cloneTheme(value) {
  if (Array.isArray(value)) return value.map(cloneTheme);
  if (!isObject(value)) return value;

  const result = {};
  for (const key of Object.keys(value)) {
    result[key] = cloneTheme(value[key]);
  }
  return result;
}

/**
 * Deep merge utility for objects - the result shares no reference with its inputs
 */
function deepMerge(target, source) {
  const result = cloneTheme(target);

  for (const key in source) {
    if (source[key] !== undefined && source[key] !== null) {
      if (isObject(source[key])) {
        result[key] = deepMerge(isObject(target[key]) ? target[key] : {}, source[key]);
      } else {
        result[key] = cloneTheme(source[key]);
      }
    }
  }

  return result;
}

/**
 * Create a theme by merging user configuration with defaults
 *
 * @param {Object} userTheme - User theme configuration
 * @returns {Object} Merged theme object
 *
 * @example
 * const theme = createTheme({
 *   background: 'black',
 *   foreground: 'white',
 *   primary: 'cyan',
 *   components: {
 *     box: { color: 'cyan' }
 *   }
 * });
 */
export function createTheme(userTheme = {}) {
  if (!userTheme || typeof userTheme !== 'object') {
    return cloneTheme(DEFAULT_THEME);
  }

  return deepMerge(DEFAULT_THEME, userTheme);
}

/**
 * Resolve a color from the theme by path
 * Supports dot notation for nested properties
 *
 * @param {Object} theme - Theme object
 * @param {string} path - Dot-separated path to color (e.g., 'primary', 'components.button.bg')
 * @returns {string|null} Resolved color or null
 *
 * @example
 * resolveThemeColor(theme, 'primary') // 'blue'
 * resolveThemeColor(theme, 'components.button.bg') // 'blue'
 */
export function resolveThemeColor(theme, path) {
  if (!theme || !path) return null;

  const parts = path.split('.');
  let current = theme;

  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = current[part];
    } else {
      return null;
    }
  }

  return typeof current === 'string' ? current : null;
}
