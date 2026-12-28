/**
 * Vue warnings and errors of a mounted app reach the debug server
 */

import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import { defineComponent, h, ref } from 'vue';
import { TextBox } from '../../src/index.js';
import { nextTick } from '../helpers/test-utils.js';
import { mountApp, unmountApp, unmountApps } from '../helpers/mount.js';

const Panel = defineComponent({
  name: 'Panel',
  props: { size: Number, fail: Boolean },
  render() {
    if (this.fail) throw new Error('boom');
    return h(TextBox, () => 'panel');
  }
});

let warn;
let error;
let log;

beforeEach(() => {
  warn = spyOn(console, 'warn').mockImplementation(() => {});
  log = spyOn(console, 'log').mockImplementation(() => {});
  error = spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  unmountApps();
  warn.mockRestore();
  error.mockRestore();
  log.mockRestore();
});

const debugServer = { enabled: true, port: 0, memoryStatsIntervalMs: 0 };

async function mountAndStart(render, options) {
  const app = await mountApp(render, { debugServer, ...options });
  while (!app.debugServer?.eventBuffer.some(event => event.type === 'vuetty.mount')) await nextTick();
  return app;
}

const eventsOf = (app, type) => app.debugServer.eventBuffer.filter(event => event.type === type);

test('a warning of the first render, before the server runs', async () => {
  const app = await mountAndStart(() => h(Panel, { size: 'big' }));

  expect(eventsOf(app, 'vue.warn').map(({ data }) => data.message))
    .toEqual([expect.stringContaining('type check failed for prop "size"')]);
});

test('an error of a later render', async () => {
  const fail = ref(false);
  const app = await mountAndStart(() => h(Panel, { fail: fail.value }));

  fail.value = true;
  await nextTick();

  expect(eventsOf(app, 'vue.error')[0].data).toMatchObject({ message: 'boom', component: 'Panel' });
});

test('nothing is lost when the server cannot start', async () => {
  const running = await mountAndStart(() => h(TextBox, () => 'x'));
  const { port } = running.debugServer.server;
  running.debugServer.consoleInterceptor.deactivate();

  const app = await mountApp(() => h(Panel, { size: 'big' }), { debugServer: { ...debugServer, port } });
  for (let i = 0; i < 50 && warn.mock.calls.length === 0; i++) await nextTick();

  expect(app.debugServer).toBeNull();
  expect(warn.mock.calls[0][0]).toStartWith('[Vue] Invalid prop');
});

test('Vue keeps its own handlers without console capture', async () => {
  const app = await mountApp(() => h(TextBox, () => 'x'), { debugServer: { ...debugServer, captureConsole: false } });

  expect(app.app.config.warnHandler).toBeUndefined();
  unmountApp(app);
});
