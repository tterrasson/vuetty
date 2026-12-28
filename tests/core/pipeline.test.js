/**
 * Consistency of layout, output and click regions across updates of a real app
 */

import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { h, nextTick as flush, ref, shallowRef } from 'vue';
import {
  Box, Button, Checkbox, Col, Radiobox, Row, SelectInput, Table, Tabs, TextBox, TextInput, Tree, Vuetty
} from '../../src/index.js';
import { DebugServer } from '../../src/debug/DebugServer.js';
import { nextTick as settle, setMockTerminalSize, stripAnsi } from '../helpers/test-utils.js';

let vuetty = null;

async function mount(render, options = {}) {
  setMockTerminalSize(40, 80);
  vuetty = new Vuetty(options);
  // Never touch the real stdin
  vuetty.inputManager.enable = () => {};
  vuetty.createApp({ render });
  vuetty.mount();
  await settle();
  return vuetty;
}

const lines = () => stripAnsi(vuetty.getOutput()).split('\n').map(line => line.trimEnd());
const findNode = (type, node = vuetty.rootContainer) =>
  node.type === type ? node : node.children.map(child => findNode(type, child)).find(Boolean);
const regions = () => vuetty.rootContainer._clickRegions.map(({ x, y }) => [x, y]);

afterEach(() => {
  vuetty?.unmount();
  vuetty = null;
});

describe('Layout invalidation', () => {
  test('a longer option label widens a SelectInput', async () => {
    const options = shallowRef([{ label: 'a', value: 1 }]);
    await mount(() => h(Row, () => h(SelectInput, { options: options.value })));
    const before = findNode('selectinput').cachedLayoutMetrics.width;

    options.value = [{ label: 'a'.repeat(50), value: 1 }];
    await settle();

    expect(findNode('selectinput').cachedLayoutMetrics.width).toBe(before + 30);
  });

  test('a fractional flex change moves the siblings', async () => {
    const flex = ref(0.5);
    await mount(() => h(Row, () => [
      h(Col, { flex: flex.value }, () => h(TextBox, () => 'a')),
      h(Col, { flex: 1 }, () => h(TextBox, () => 'b'))
    ]));
    const before = lines()[0].indexOf('b');

    flex.value = 0.9;
    await settle();

    expect(lines()[0].indexOf('b')).toBeGreaterThan(before);
  });

  test('new Tree data changes its height', async () => {
    const data = shallowRef([{ name: 'a' }]);
    await mount(() => h(Tree, { data: data.value }));

    data.value = [{ name: 'a', children: [{ name: 'b' }] }];
    await settle();

    expect(findNode('tree').cachedLayoutMetrics.height).toBe(2);
  });

  test('a text change deep in a long list is laid out again', async () => {
    const word = ref('x');
    await mount(() => h(Row, () => [
      ...Array.from({ length: 30 }, (_, i) => h('text-holder', { key: i }, i === 7 ? word.value : '')),
      h(TextBox, () => 'end')
    ]));
    const compute = spyOn(vuetty.layoutEngine, 'buildYogaTree');

    word.value = 'xy';
    await settle();

    expect(compute).toHaveBeenCalled();
  });

  test('an unchanged tree is not laid out again', async () => {
    const color = ref('red');
    await mount(() => h(TextBox, { color: color.value }, () => 'x'));
    const build = spyOn(vuetty.layoutEngine, 'buildYogaTree');

    color.value = 'blue';
    await settle();

    expect(build).not.toHaveBeenCalled();
  });

  test('a clean subtree is rendered again when a sibling removal resizes it', async () => {
    const show = ref(true);
    const text = 'word '.repeat(14).trim();
    await mount(() => h(Row, () => [
      h(Col, () => h(TextBox, () => text)),
      show.value ? h(Col, () => h(TextBox, () => 'side')) : null
    ]));
    expect(lines()[0]).toContain('side');

    show.value = false;
    await settle();

    expect(lines()[0]).toBe(text);
  });
});

describe('Component props', () => {
  test('Box, TextBox and TextInput follow every prop', async () => {
    const changed = ref(false);
    await mount(() => h(Box, { title: changed.value ? 'New' : 'Old' }, () => [
      h(TextBox, { paddingLeft: changed.value ? 3 : 0 }, () => 'text'),
      h(TextInput, { placeholder: changed.value ? 'after' : 'before', disabled: changed.value })
    ]));

    changed.value = true;
    await settle();

    const output = lines().join('\n');
    expect(output).toContain('New');
    expect(output).toContain('│   text');
    expect(output).toContain('after');
    expect(output).not.toContain('before');
  });
});

describe('Width props', () => {
  const options = [{ label: 'a', value: 1 }];
  const components = {
    Checkbox: [Checkbox, { options }, 30],
    Radiobox: [Radiobox, { options }, 30],
    SelectInput: [SelectInput, { options }, 30],
    TextInput: [TextInput, {}, 32],
    Button: [Button, { label: 'a' }, 30],
    Box: [Box, {}, 30]
  };
  const borderWidth = () => lines().map(line => line.match(/[┌╭]─+[┐╮]/)?.[0].length).find(Boolean);

  for (const [name, [component, props, expected]] of Object.entries(components)) {
    test(`${name} keeps its width across renders`, async () => {
      const tick = ref(0);
      await mount(() => [
        h(component, { ...props, width: 30 }),
        h(TextBox, () => `tick ${tick.value}`)
      ]);
      expect(borderWidth()).toBe(expected);

      tick.value++;
      vuetty.rootContainer.children.forEach(child => { child.isDirty = true; });
      await settle();

      expect(borderWidth()).toBe(expected);
      expect(vuetty.rootContainer.children.some(child => child.props.width === 30)).toBe(true);
    });

    test(`${name} accepts a percentage`, async () => {
      await mount(() => h(component, { ...props, width: '50%' }));
      expect(borderWidth()).toBeGreaterThanOrEqual(40);
      expect(borderWidth()).toBeLessThanOrEqual(42);
    });
  }

  test('a failed render gives the node its width back', async () => {
    const onError = () => {};
    await mount(() => h(Checkbox, { options, width: 30 }), { onError });
    const node = findNode('checkbox');
    node.props.options = [null];
    node.isDirty = true;

    vuetty.scheduleRender();
    await settle();

    expect(node.props.width).toBe(30);
  });

  test('a percentage is resolved for the children too', async () => {
    await mount(() => h(Box, { width: '50%' }, () => h(TextBox, () => 'word '.repeat(12))));

    expect(findNode('textbox').cachedLayoutMetrics).toMatchObject({ width: 38, height: 2 });
    expect(findNode('textbox').props._injectedWidth).toBe(38);
  });

  test('width 0 is not the full width', async () => {
    const width = ref(10);
    await mount(() => h(Box, { width: width.value, border: false }, () => h(TextBox, () => 'abc')));
    const build = spyOn(vuetty.layoutEngine, 'buildYogaTree');

    width.value = 0;
    await settle();

    const [, availableWidth] = build.mock.calls.find(([node]) => node.type === 'textbox');
    expect(availableWidth).toBe(0);
  });
});

describe('Click regions', () => {
  test('wrapped rows: each line has its own Y', async () => {
    await mount(() => h(Row, { flexWrap: 'wrap', padding: 1 }, () => [
      h(Button, { label: 'a'.repeat(40) }),
      h(Button, { label: 'b'.repeat(40) })
    ]));

    expect(regions()).toEqual([[1, 1], [1, 4]]);
    expect(lines()[5]).toContain('bbb');
  });

  test('are where nested boxes draw their content', async () => {
    await mount(() => h(Box, { padding: 1 }, () => h(Box, () => h(Button, { label: 'Go' }))));
    const y = lines().findIndex(line => line.includes('Go')) - 1;

    expect(regions()).toEqual([[lines()[y].lastIndexOf('╭'), y]]);
  });

  test('buttons of an unchanged box stay clickable, and follow it', async () => {
    const text = ref('one');
    await mount(() => [
      h(TextBox, () => text.value),
      h(Box, () => [h(Button, { label: 'A' }), h(Button, { label: 'B' })])
    ]);
    const before = regions();
    expect(before).toHaveLength(2);

    text.value = 'one\ntwo';
    await settle();

    expect(regions()).toEqual(before.map(([x, y]) => [x, y + 1]));
  });

  test('a box rendered again without its children keeps their regions', async () => {
    const title = ref('one');
    await mount(() => h(Box, { title: title.value }, () => h(Button, { label: 'A' })));
    const before = regions();
    expect(before).toHaveLength(1);

    title.value = 'two';
    await settle();

    expect(regions()).toEqual(before);
  });
});

describe('Wide characters', () => {
  test('Table columns stay aligned', async () => {
    await mount(() => h(Table, {
      headers: ['名前の列', 'b'], rows: [['日本語テキスト', '👍👍👍👍']], columnWidths: [8, 7], height: 1, disabled: true
    }));

    const widths = lines().filter(Boolean).map(line => Bun.stringWidth(line));
    expect(new Set(widths)).toEqual(new Set([18]));
    expect(vuetty.getOutput()).not.toContain('\ufffd');
  });

  describe('TextInput', () => {
    const family = '👨‍👩‍👧';
    let value;
    const type = async (...keys) => {
      for (const key of keys) vuetty.inputManager.handleKeyPress(key);
      await flush();
      await settle();
    };
    const mountInput = (initial, props = {}) => {
      value = initial;
      return mount(() => h(TextInput, {
        modelValue: initial, width: 10, 'onUpdate:modelValue': (next) => { value = next; }, ...props
      }));
    };

    test('moves and deletes by whole characters', async () => {
      await mountInput(`a${family}é`);

      await type('\x1b[D', '\x7f');
      expect(value).toBe('aé');

      await type('\x1b[H', '\x1b[3~', '👍');
      expect(value).toBe('👍é');
    });

    test('wraps on display width and keeps borders aligned', async () => {
      await mountInput('日本語日本語日本');

      const widths = lines().filter(line => /^[┌│└]/.test(line)).map(line => Bun.stringWidth(line));
      expect(widths).toEqual([12, 12, 12, 12]);
    });

    test('moves between lines keeping the visual column', async () => {
      await mountInput('日本語\nabcdef', { multiline: true });

      // From the end of "abcdef" (column 6) up to the end of the first line, then back one character
      await type('\x1b[A', '\x1b[D', 'x');

      expect(value).toBe('日本x語\nabcdef');
    });

    test('maxLength never cuts a character', async () => {
      await mountInput('abc', { maxLength: 4 });
      vuetty.inputManager.handlePaste('👍');
      await settle();
      expect(value).toBe('abc');
    });
  });
});

describe('Debug server', () => {
  test('unmounting while it loads never starts it', async () => {
    const start = spyOn(DebugServer.prototype, 'start').mockImplementation(async () => {});
    try {
      await mount(() => h(TextBox, () => 'x'));
      vuetty.debug.config = { enabled: true };

      const starting = vuetty.debug.start();
      vuetty.unmount();
      vuetty = null;
      await starting;

      expect(start).not.toHaveBeenCalled();
    } finally {
      start.mockRestore();
    }
  });

  test('unmounting while it starts stops it', async () => {
    let started;
    const start = spyOn(DebugServer.prototype, 'start')
      .mockImplementation(() => new Promise(resolve => { started = resolve; }));
    const stop = spyOn(DebugServer.prototype, 'stop').mockImplementation(() => {});
    try {
      await mount(() => h(TextBox, () => 'x'));

      const starting = vuetty.debug.start();
      while (!started) await settle();
      vuetty.unmount();
      vuetty = null;
      stop.mockClear();
      started();
      await starting;

      expect(stop).toHaveBeenCalledTimes(1);
    } finally {
      start.mockRestore();
      stop.mockRestore();
    }
  });
});

test('Tabs children get the resolved panel width', async () => {
  await mount(() => h(Tabs, { tabs: [{ label: 'A', value: 'a' }], modelValue: 'a', width: '50%' }, () =>
    h(TextBox, () => 'panel')));
  expect(lines().join('\n')).toContain('╭' + '─'.repeat(38) + '╮');
});
