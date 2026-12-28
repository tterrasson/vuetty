// src/core/vuetty.js
import { reactive } from 'vue';
import chalk from 'chalk';
import { createTUIRenderer } from './renderer.js';
import { TUINode } from './node.js';
import { InputManager } from './inputManager.js';
import { InputDispatcher } from './inputDispatcher.js';
import { TerminalLifecycle } from './terminalLifecycle.js';
import { ViewportController } from './viewportController.js';
import { ClickRouter } from './clickRouter.js';
import { CacheManager } from './cacheManager.js';
import { DebugBootstrap } from './debugBootstrap.js';
import { LogUpdate } from './logUpdate.js';
import { YogaLayoutEngine } from './layoutEngine.js';
import { createTheme } from './theme.js';
import {
  VUETTY_INPUT_MANAGER_KEY,
  VUETTY_ROUTER_KEY,
  VUETTY_RENDERER_KEY,
  VUETTY_VIEWPORT_STATE_KEY,
  VUETTY_INSTANCE_KEY,
  VUETTY_THEME_KEY
} from './vuettyKeys.js';
import { initializeCacheConfig } from '@infra/cacheConfig.js';
import { colorToAnsiBg } from '@utils/colorUtils.js';
// Also registers the render handlers of the components
import * as VuettyComponents from '@components/index.js';
// Registers the built-in effects
import '@effects/index.js';

/**
 * Vuetty - TUI Framework using Vue Custom Renderer
 * uses alternate screen buffer for clean rendering
 *
 * Composes the services running an app and connects them to each other.
 */
export class Vuetty {
  constructor(options = {}) {
    this.config = { ...options };

    if (options.cache) {
      initializeCacheConfig(options.cache);
    }

    // Force chalk colors if requested (useful for tests)
    if (options.forceColors) {
      chalk.level = 3; // Force 16m colors
    }

    // Reactive so theme updates trigger renders
    this.theme = reactive(createTheme(options.theme || {}));
    this.theme.version = 0; // Initialize theme version for reactivity
    this.themeBgCode = colorToAnsiBg(this.theme.background);

    this.rootContainer = new TUINode('root');
    this.app = null;
    this.renderer = null;
    // Created by mount()
    this.layoutEngine = null;
    this.logUpdate = null;

    this.debug = new DebugBootstrap(this, options.debugServer);
    this.terminal = new TerminalLifecycle({ onResize: () => this.performResize() });
    this.cacheManager = new CacheManager(this);

    this.viewportController = new ViewportController(options, {
      getBackgroundCode: () => this.themeBgCode,
      onScroll: () => this.clickRouter.invalidate(),
      renderScroll: () => this.renderScroll(),
      repaint: () => {
        this.logUpdate.clear();
        this.render();
      }
    });

    this.inputManager = new InputManager({
      onExit: () => this.handleExit(),
      onInputChange: () => this.scheduleRender()
    });

    this.clickRouter = new ClickRouter({
      maxRegions: options.maxClickRegions ?? 500,
      maxHandlers: options.maxClickHandlers ?? 200,
      root: this.rootContainer,
      viewport: this.viewport,
      onHandled: () => this.inputManager.onInputChange(),
      capture: (type, payload) => this.debug.capture(type, payload)
    });

    this.inputDispatcher = new InputDispatcher({
      scroller: this,
      viewport: this.viewport,
      inputManager: this.inputManager,
      clickRouter: this.clickRouter
    });
  }

  // ============================================================
  // STATE OF THE SERVICES
  // ============================================================

  get viewport() {
    return this.viewportController.viewport;
  }

  get viewportState() {
    return this.viewportController.viewportState;
  }

  get clickMap() {
    return this.clickRouter.clickMap;
  }

  get debugServer() {
    return this.debug.server;
  }

  // ============================================================
  // APP LIFECYCLE
  // ============================================================

  /**
   * Create a TUI app from a Vue component
   */
  createApp(rootComponent, rootProps = null) {
    this.renderer = createTUIRenderer({
      onUpdate: (output) => this.handleUpdate(output),
      rootContainer: this.rootContainer,
      // Unmounting the app still schedules a render, after the engine is released
      canRender: () => this.layoutEngine !== null && this.logUpdate !== null,
      onError: (error) => this.handleRenderError(error),
      beforeRender: (container) => this.computeLayout(container),
      // Positions of the clickable regions come from the render
      afterRender: () => this.clickRouter.refresh()
    });

    this.renderer.vuettyInstance = this;
    this.app = this.renderer.createApp(rootComponent, rootProps);

    return this.app;
  }

  /**
   * Install a plugin (must be called after createApp, before mount)
   * @param {Object} plugin - Vue plugin to install
   * @returns {Vuetty} - Returns this for chaining
   */
  use(plugin, ...options) {
    this.requireApp().use(plugin, ...options);
    return this;
  }

  /**
   * Provide a router instance to the app
   */
  provideRouter(router) {
    this.requireApp().provide(VUETTY_ROUTER_KEY, router);
  }

  requireApp() {
    if (!this.app) {
      throw new Error('No app created. Call createApp() first.');
    }
    return this.app;
  }

  /**
   * Mount the app
   */
  mount() {
    const app = this.requireApp();

    this.terminal.enter({
      background: this.theme.background,
      mouseTracking: this.viewport.mouseTrackingEnabled
    });
    this.terminal.watchSignals();

    // Components read the terminal size while mounting
    this.viewportController.readTerminalDimensions();
    this.logUpdate = new LogUpdate(process.stdout);
    this.layoutEngine = new YogaLayoutEngine();

    app.provide(VUETTY_INPUT_MANAGER_KEY, this.inputManager);
    app.provide(VUETTY_RENDERER_KEY, this.renderer);
    app.provide(VUETTY_VIEWPORT_STATE_KEY, this.viewportState);
    app.provide(VUETTY_INSTANCE_KEY, this);
    app.provide(VUETTY_THEME_KEY, this.theme);
    this.debug.watchApp(app);
    app.mount(this.rootContainer);

    this.inputManager.setVuettyInstance(this);
    this.inputManager.setViewportHandler(this.inputDispatcher.handle);
    this.inputManager.enable();

    this.registerGlobalComponents();
    this.terminal.watchResize();

    if (this.debug.config?.enabled) {
      this.debug.start();
    }

    return this;
  }

  /**
   * Unmount the app
   */
  unmount() {
    this.viewportController.cancelPendingScroll();
    this.terminal.unwatchResize();
    this.terminal.unwatchSignals();

    // Disable input handling and clear registered components
    this.inputManager.disable();
    this.inputManager.clear();

    this.app?.unmount();

    this.logUpdate?.done();
    this.logUpdate = null;
    this.layoutEngine?.clearCache();
    this.layoutEngine = null;

    // Release all node references
    this.clickRouter.clear();
    this.rootContainer.cleanup();
    this.viewportController.resetVisibleLinesCache();

    this.debug.stop();

    this.terminal.leave({ mouseTracking: this.viewport.mouseTrackingEnabled });

    return this;
  }

  /**
   * Handle exit signal (Ctrl+C)
   */
  handleExit() {
    this.unmount();
    process.exit(0);
  }

  /**
   * Register all Vuetty components globally
   */
  registerGlobalComponents() {
    try {
      for (const component of Object.values(VuettyComponents)) {
        if (component?.name && typeof component.setup === 'function') {
          this.app?.component?.(component.name, component);
        }
      }
    } catch (error) {
      console.error('[Vuetty] Failed to register global components:', error);
      this.debug.captureError('Failed to register global components', error);
    }
  }

  // ============================================================
  // RENDERING
  // ============================================================

  /**
   * Schedule a render pass. Calls made before it runs are coalesced.
   */
  scheduleRender() {
    this.renderer?.requestUpdate?.();
  }

  computeLayout(container) {
    const { terminalWidth, terminalHeight } = this.viewport;
    this.debug.capture('layout.compute', { width: terminalWidth, height: terminalHeight });

    // Read the flags first: computing the layout resets them
    const isDirty = container.isLayoutDirty || container.childrenDirty;
    this.layoutEngine.computeLayout(container, terminalWidth, terminalHeight);
    if (isDirty) this.clickRouter.invalidate();
  }

  /**
   * Handle output updates from renderer
   */
  handleUpdate(output) {
    this._lastRenderError = null;

    // Content changed - positions may have shifted, need to rebuild clickMap
    if (this.viewportController.setOutput(output)) {
      this.clickRouter.invalidate();
    }

    this.render();
  }

  /**
   * Render current output to terminal
   */
  render() {
    this.viewportController.syncWithOutput();
    this.logUpdate.render(this.viewportController.composeVisibleOutput());
    this.clickRouter.syncScroll();
  }

  /**
   * Render after scroll - uses cached content, just changes visible slice
   */
  renderScroll() {
    this.viewportController.updateContentHeight();
    this.viewportController.clampScrollOffset();
    this.logUpdate.render(this.viewportController.composeVisibleOutput());
  }

  /**
   * Handle an error thrown while rendering: the app keeps running
   * and the next update renders again.
   */
  handleRenderError(error) {
    // The terminal may hold anything by now, repaint it entirely next time
    this.logUpdate?.clear();
    this.debug.captureError('Render error', error);

    if (typeof this.config.onError === 'function') {
      this.config.onError(error);
      return;
    }

    // An animated app would log the same failure on every frame
    const message = String(error);
    if (message === this._lastRenderError) return;
    this._lastRenderError = message;
    console.error('[Vuetty] Render error:', error);
  }

  /**
   * Take a new terminal size into account (called once the resize has settled)
   */
  performResize() {
    this.viewportController.refreshTerminalDimensions();

    this.debug.capture('vuetty.resize', {
      width: this.viewport.terminalWidth,
      height: this.viewport.terminalHeight,
      version: this.viewportState.version
    });

    this.logUpdate?.clear();
    this.cacheManager.invalidateLayout();
    this.renderer?.forceUpdate?.();
  }

  /**
   * Clear terminal
   */
  clear() {
    process.stdout.write('\x1b[2J\x1b[0f');
    this.logUpdate?.clear();
  }

  /**
   * Get current output as string (for testing)
   */
  getOutput() {
    return this.viewportController.output;
  }

  /**
   * Forget the lines split from the current output
   */
  resetVisibleLinesCache() {
    this.viewportController.resetVisibleLinesCache();
  }

  // ============================================================
  // SCROLLING
  // ============================================================

  /**
   * Scroll viewport up by N lines
   */
  scrollUp(lines = 1) {
    this.viewportController.scrollBy(-lines);
  }

  /**
   * Scroll viewport down by N lines
   */
  scrollDown(lines = 1) {
    this.viewportController.scrollBy(lines);
  }

  /**
   * Scroll to top of content
   */
  scrollToTop() {
    if (this.viewportController.moveTo(0)) this.render();
  }

  /**
   * Scroll to bottom of content
   */
  scrollToBottom() {
    if (this.viewportController.moveTo(this.viewport.maxScrollOffset)) this.render();
  }

  /**
   * Page up (scroll up by full terminal height)
   */
  pageUp() {
    this.scrollUp(this.viewport.terminalHeight);
  }

  /**
   * Page down (scroll down by full terminal height)
   */
  pageDown() {
    this.scrollDown(this.viewport.terminalHeight);
  }

  // ============================================================
  // MOUSE
  // ============================================================

  /**
   * Enable mouse tracking (wheel scrolling)
   */
  enableMouseTracking() {
    this.setMouseTracking(true);
  }

  /**
   * Disable mouse tracking (allow native text selection)
   */
  disableMouseTracking() {
    this.setMouseTracking(false);
  }

  /**
   * Toggle mouse tracking on/off (Alt+M)
   */
  toggleMouseTracking() {
    this.setMouseTracking(!this.viewport.mouseTrackingEnabled);
  }

  setMouseTracking(enabled) {
    if (this.viewport.mouseTrackingEnabled === enabled) return;

    this.terminal.setMouseTracking(enabled);
    this.viewport.mouseTrackingEnabled = enabled;
    // The scroll indicator displays the mode
    this.render();
  }

  /**
   * Register a click handler for a component
   */
  registerClickHandler(componentId, handler) {
    this.clickRouter.register(componentId, handler);
  }

  /**
   * Unregister click handler
   */
  unregisterClickHandler(componentId) {
    this.clickRouter.unregister(componentId);
  }

  // ============================================================
  // EXTERNAL APPS
  // ============================================================

  /**
   * Temporarily hand terminal control to an external full-screen app (vi, nano, etc.)
   * and restore Vuetty state once it exits.
   * @param {string} command - Executable to run (for example: "vi")
   * @param {string[]} args - Command arguments
   * @param {Object} options - Spawn options (stdio is always forced to "inherit")
   * @param {boolean} [options.preserveAlternateBuffer=true] - Keep current alternate buffer.
   * @returns {Object} Spawn result
   */
  runExternalApp(command, args = [], options = {}) {
    if (!command || typeof command !== 'string') {
      throw new Error('runExternalApp(command, args, options): command must be a non-empty string.');
    }

    // Support runExternalApp('vi', { cwd: '/tmp' })
    if (args && !Array.isArray(args) && typeof args === 'object') {
      options = args;
      args = [];
    }

    if (!Array.isArray(args)) {
      throw new Error('runExternalApp(command, args, options): args must be an array of strings.');
    }

    if (!this.logUpdate || !this.renderer) {
      throw new Error('runExternalApp() requires a mounted Vuetty instance.');
    }

    const { preserveAlternateBuffer = true, ...spawnOptions } = options;
    const wasInputEnabled = this.inputManager.enabled;

    // Avoid writes while the external app controls the terminal
    this.viewportController.cancelPendingScroll();

    try {
      if (wasInputEnabled) this.inputManager.disable();

      return this.terminal.runExternal(command, args, spawnOptions, {
        preserveAlternateBuffer,
        mouseTracking: this.viewport.mouseTrackingEnabled,
        background: this.theme.background
      });
    } finally {
      if (wasInputEnabled) this.inputManager.enable();

      // The terminal size may have changed while the external app was active
      this.viewportController.refreshTerminalDimensions();
      this.clickRouter.invalidate();
      this.logUpdate.clear();
      this.renderer.forceUpdate();
    }
  }

  // ============================================================
  // MEMORY MANAGEMENT
  // ============================================================

  /**
   * Get comprehensive memory diagnostics
   * @returns {object} Memory statistics
   */
  getMemoryStats() {
    return this.cacheManager.getStats();
  }

  /**
   * Force clear all caches to reclaim memory
   * @returns {object} Memory stats after cleanup
   */
  clearAllCaches() {
    this.cacheManager.clearAll();
    return this.getMemoryStats();
  }
}

/**
 * Factory function
 */
export function createVuetty(options) {
  return new Vuetty(options);
}

/**
 * Quick utility to create and mount a TUI app
 */
export function vuetty(component, options = {}) {
  const app = new Vuetty(options);
  app.createApp(component);
  app.mount();
  return app;
}

export default Vuetty;
