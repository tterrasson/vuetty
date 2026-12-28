/**
 * A component registers its layout and its rendering in two registries:
 * forgetting one of them does not fail, it silently falls back to the defaults.
 */
import { expect, test } from 'bun:test';
import '../../src/index.js';
import { componentHandlerRegistry } from '../../src/core/componentHandlers.js';
import { renderHandlerRegistry } from '../../src/core/renderHandlers.js';

// Drawn by the default renderer
const LAYOUT_ONLY = ['root', 'text'];

// Sized by the default layout
const RENDER_ONLY = ['codediff', 'gradient', 'list', 'progressbar', 'spinner', 'tabs'];

test('every component has a layout handler and a render handler', () => {
  const layoutTypes = [...componentHandlerRegistry.handlers.keys()];
  const renderTypes = [...renderHandlerRegistry.handlers.keys()];

  expect(layoutTypes.filter(type => !renderTypes.includes(type)).sort()).toEqual(LAYOUT_ONLY);
  expect(renderTypes.filter(type => !layoutTypes.includes(type)).sort()).toEqual(RENDER_ONLY);
});
