// src/core/debugBootstrap.js
import { ConsoleInterceptor } from '../debug/consoleInterceptor.js';

/**
 * Loads, starts and stops the optional debug server of a Vuetty instance
 */
export class DebugBootstrap {
  /**
   * @param {Vuetty} vuetty
   * @param {boolean|Object} [config] - `true` / `false` are shorthands for `{ enabled }`
   */
  constructor(vuetty, config) {
    this.vuetty = vuetty;
    this.config = typeof config === 'boolean' ? { enabled: config } : config;
    this.server = null;
    this._pendingVueEvents = null; // waiting for the server to start, null otherwise
    this._session = null; // identifies the current mount, null once unmounted
  }

  /**
   * Report an event, if there is a server to receive it
   */
  capture(type, payload) {
    this.server?.captureEvent(type, payload);
  }

  /**
   * Report an error caught by the framework
   */
  captureError(message, error) {
    this.capture('vue.error', {
      message,
      error: error?.message ?? String(error),
      stack: error?.stack
    });
  }

  /**
   * Report the warnings and errors of a Vue app. Call it before mounting: the
   * server starts later, what happens until then is sent once it runs.
   */
  watchApp(app) {
    if (!this.config?.enabled || this.config.captureConsole === false) return;

    this._pendingVueEvents = [];
    new ConsoleInterceptor({
      captureEvent: (type, data) => this.reportVueEvent(type, data)
    }).interceptVueWarnings(app);
  }

  reportVueEvent(type, data) {
    if (this._pendingVueEvents) {
      this._pendingVueEvents.push([type, data]);
    } else if (this.server) {
      this.capture(type, data);
    } else {
      // No server to show it: do not swallow it
      const log = type === 'vue.warn' ? console.warn : console.error;
      log(`[Vue] ${data.message}`, data.stack || data.trace);
    }
  }

  flushVueEvents() {
    const events = this._pendingVueEvents ?? [];
    this._pendingVueEvents = null;
    for (const [type, data] of events) this.reportVueEvent(type, data);
  }

  /**
   * Load and start the debug server.
   * The app may be unmounted (or mounted again) during any of the awaits: a
   * server started for a past session is stopped right away.
   */
  async start() {
    const session = {};
    this._session = session;

    try {
      const [{ DebugServer }, { serializeViewport }] = await Promise.all([
        import('../debug/DebugServer.js'),
        import('../debug/serializer.js')
      ]);
      if (this._session !== session) return;

      const server = new DebugServer(this.config);
      this.server = server;
      server.setVuettyInstance(this.vuetty);
      this.vuetty.clickMap.setDebugServer(server);

      await server.start();
      if (this._session !== session) {
        server.stop();
        return;
      }

      // Only log to terminal if console not captured
      if (!server.consoleInterceptor?.isActive) {
        console.log(`Debug server running at http://${server.config.host}:${server.config.port}`);
      }

      this.capture('vuetty.mount', { viewport: serializeViewport(this.vuetty.viewport) });
      this.flushVueEvents();
    } catch (error) {
      if (this._session === session) this.release();
      console.error('[Vuetty] Failed to start debug server:', error);
    }
  }

  /**
   * Stop the server, even if it is still starting
   */
  stop() {
    this._session = null;
    this.capture('vuetty.unmount', {});
    this.server?.stop();
    this.release();
  }

  /**
   * Forget the server
   */
  release() {
    if (this.server) {
      this.server = null;
      this.vuetty.clickMap.setDebugServer(null);
    }
    this.flushVueEvents();
  }
}
