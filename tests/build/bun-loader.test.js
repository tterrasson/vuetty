/**
 * Tests for the Bun plugin: .vue files are imported for real
 */

import { afterEach, expect, spyOn, test } from 'bun:test';
import { h } from 'vue';
import '../../src/build/bun-loader.js';
import { mountApp, screenText, unmountApps } from '../helpers/mount.js';

afterEach(unmountApps);

test('an imported .vue file is a working component', async () => {
  const { default: Greeting } = await import('../fixtures/Greeting.vue');
  const app = await mountApp(() => h(Greeting, { name: 'vuetty' }));

  expect(screenText(app).trim()).toBe('hello vuetty');
});

test('a .vue file that does not compile fails to import, with the reason logged', async () => {
  const consoleError = spyOn(console, 'error').mockImplementation(() => {});

  try {
    await expect(import('../fixtures/Broken.vue')).rejects.toThrow('SFC compilation failed');

    const logged = consoleError.mock.calls.flat().join('\n');
    expect(logged).toContain('Broken.vue');
    expect(logged).toContain('Script/Template Compilation Error');
  } finally {
    consoleError.mockRestore();
  }
});
