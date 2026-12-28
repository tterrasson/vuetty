/**
 * Helpers mounting real apps: Vue, layout engine, renderer and input handling
 */

import { Vuetty } from '../../src/index.js';
import { nextTick, stripAnsi } from './test-utils.js';

const mountedApps = new Set();

/**
 * Mount an app from a render function, and wait for its first output
 *
 * @param {Function} render - Render function of the root component
 * @param {Object} options - Vuetty options
 * @returns {Promise<Vuetty>}
 */
export async function mountApp(render, options = {}) {
  const app = new Vuetty(options);
  // Never touch the real stdin
  app.inputManager.enable = () => {};
  app.createApp({ render });
  app.mount();
  mountedApps.add(app);
  await nextTick();
  return app;
}

/**
 * Unmount every app still mounted: call it in afterEach()
 */
export function unmountApps() {
  for (const app of mountedApps) app.unmount();
  mountedApps.clear();
}

/**
 * Unmount one app before the end of the test
 */
export function unmountApp(app) {
  mountedApps.delete(app);
  app.unmount();
}

/**
 * Text on screen, without styles
 */
export function screenText(app) {
  return stripAnsi(app.getOutput());
}

/**
 * Press a key (raw terminal input), and wait for the resulting output
 */
export async function pressKey(app, key) {
  app.inputManager.handleKeyPress(key);
  await nextTick();
}

/**
 * Find the first node of a type in a rendered tree
 */
export function findNode(node, type) {
  if (node.type === type) return node;
  for (const child of node.children) {
    const found = findNode(child, type);
    if (found) return found;
  }
  return null;
}
