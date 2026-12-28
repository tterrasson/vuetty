/**
 * Apps running side by side, and input shared between components and shortcuts
 */

import { afterEach, describe, expect, mock, test } from 'bun:test';
import { h, ref } from 'vue';
import { Box, Button, SelectInput, Tabs, TextBox, Vuetty } from '../../src/index.js';
import { nextTick as settle, setMockTerminalSize, stripAnsi } from '../helpers/test-utils.js';

let apps = [];

async function mount(render, options = {}) {
  const app = new Vuetty(options);
  // Never touch the real stdin
  app.inputManager.enable = () => {};
  app.createApp({ render });
  app.mount();
  apps.push(app);
  await settle();
  return app;
}

afterEach(() => {
  apps.forEach(app => app.unmount());
  apps = [];
});

describe('Several instances', () => {
  test('keep their own viewport and click regions', async () => {
    const label = ref('one');
    const content = () => h(Box, () => [
      h(TextBox, () => `${label.value} ${'word '.repeat(12)}`),
      h(Button, { label: 'Go' })
    ]);
    const boxWidth = (app) => stripAnsi(app.getOutput()).match(/╭─+╮/)[0].length;
    const injectedWidth = (app) => app.rootContainer.children[0].children[0].props._injectedWidth;

    setMockTerminalSize(24, 40);
    const narrow = await mount(content);
    setMockTerminalSize(24, 100);
    const wide = await mount(content);

    label.value = 'two';
    await settle();

    expect([narrow, wide].map(boxWidth)).toEqual([40, 100]);
    expect([narrow, wide].map(injectedWidth)).toEqual([38, 98]);
    // The text wraps to two lines in the narrow one only
    expect([narrow, wide].map(app => app.clickMap.regions.map(region => region.absY))).toEqual([[3], [2]]);
  });

  test('unmounting one leaves the other working', async () => {
    const label = ref('one');
    const first = await mount(() => h(TextBox, () => label.value));
    const second = await mount(() => h(TextBox, () => label.value));
    first.unmount();
    apps = [second];

    label.value = 'two';
    await settle();

    expect(stripAnsi(second.getOutput()).trim()).toBe('two');
  });
});

describe('Keys and global shortcuts', () => {
  async function mountWithShortcut(render) {
    const app = await mount(render);
    const shortcut = mock(() => true);
    app.inputManager.registerComponent('shortcut', shortcut, { focusable: false });
    const isFree = (key) => {
      shortcut.mockClear();
      app.inputManager.handleKeyPress(key);
      return shortcut.mock.calls.length === 1;
    };
    return isFree;
  }

  for (const [name, render] of [
    ['SelectInput', () => h(SelectInput, { options: ['alpha', 'beta'] })],
    ['Tabs', () => h(Tabs, { tabs: ['alpha', 'beta'], modelValue: 'alpha' })],
    ['Button', () => h(Button, { label: 'Go' })]
  ]) {
    test(`${name} hides the keys it uses, and only them`, async () => {
      const isFree = await mountWithShortcut(render);

      expect(isFree('\r')).toBe(false);
      expect(isFree('q')).toBe(true);
    });
  }
});

test('Tabs take their colors from the theme', async () => {
  const theme = { components: { tabs: { activeColor: '#010203' } } };
  const app = await mount(() => h(Tabs, { tabs: ['a', 'b'], modelValue: 'a', disabled: true }), { theme });

  expect(app.getOutput()).toContain('\x1b[38;2;1;2;3m');
});
