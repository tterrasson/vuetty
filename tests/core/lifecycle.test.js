/**
 * Mounted apps through their life: size of the terminal, animations, failures and cleanup
 */

import { afterEach, beforeEach, describe, expect, jest, mock, spyOn, test } from 'bun:test';
import { h, ref } from 'vue';
import * as components from '../../src/index.js';
import {
  Box, Button, Checkbox, Col, Radiobox, SelectInput, Spinner, Table, Tabs, TextBox, TextInput, VirtualList
} from '../../src/index.js';
import { componentHandlerRegistry } from '../../src/core/componentHandlers.js';
import { SPINNER_FRAMES } from '../../src/components/Spinner.js';
import { getCapturedOutput } from '../setup.js';
import { nextTick, setMockTerminalSize } from '../helpers/test-utils.js';
import { mountApp, screenText, unmountApp, unmountApps } from '../helpers/mount.js';

afterEach(unmountApps);

const options = ['alpha', 'beta'];

describe('Terminal size', () => {
  const MARKDOWN = '# a\n\ntext **b**\n\n- x\n\n> q\n\n```js\nlet a\n```\n\n|a|b|\n|-|-|\n|1|2|';
  const PROPS = {
    BigText: {}, Box: { padding: 1 }, Button: { label: 'Go' }, Checkbox: { options },
    CodeDiff: { oldCode: 'a', newCode: 'b' }, Col: {}, Divider: {}, Gradient: {}, List: { items: options },
    Markdown: { content: MARKDOWN }, Newline: {}, ProgressBar: { value: 3 }, Radiobox: { options }, Row: {},
    SelectInput: { options }, Spacer: {}, Spinner: {}, Table: { headers: ['H'], rows: [['a']] },
    Tabs: { tabs: options }, TextBox: {}, TextInput: { modelValue: 'text' }, Tree: { data: [{ name: 'a' }] },
    VirtualList: { count: 5, getItem: index => index, height: 2 }
  };

  for (const [rows, columns] of [[0, 0], [1, 1], [2, 3]]) {
    test(`every component renders in a ${columns}x${rows} terminal`, async () => {
      setMockTerminalSize(rows, columns);

      for (const [name, props] of Object.entries(PROPS)) {
        const onError = mock(() => {});
        const app = await mountApp(() => h(components[name], props, () => ['some text']), { onError });

        expect({ name, errors: onError.mock.calls }).toEqual({ name, errors: [] });
        expect(app.getOutput()).not.toMatch(/NaN|undefined/);
        unmountApp(app);
      }
    });
  }

  test('an unknown size falls back to 80x24', async () => {
    setMockTerminalSize(0, 0);
    const app = await mountApp(() => h(Box, () => 'x'), { viewport: { scrollIndicatorMode: 'minimal' } });

    expect(screenText(app).split('\n')[0]).toHaveLength(80);
  });
});

describe('Resize', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  /** Mounting without timers: they are faked */
  async function flush() {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  }

  async function mount(render) {
    const mounting = mountApp(render);
    jest.advanceTimersByTime(0);
    return mounting;
  }

  async function resize(rows, columns) {
    // Emit before mocking size: in a TTY, Bun's native SIGWINCH listener
    // synchronously resets stdout.rows/columns to the real PTY dimensions.
    process.emit('SIGWINCH');
    setMockTerminalSize(rows, columns);
    jest.advanceTimersByTime(100);
    await flush();
  }

  test('the app is laid out and painted again for the new size', async () => {
    const app = await mount(() => h(Box, () => h(TextBox, () => 'word '.repeat(15).trim())));
    const boxLines = () => screenText(app).split('\n').filter(Boolean);
    expect(boxLines().map(line => line.length)).toEqual([80, 80, 80]);

    await resize(24, 40);
    expect(boxLines().map(line => line.length)).toEqual([40, 40, 40, 40, 40]);
    expect(getCapturedOutput().at(-1)).toContain('╭' + '─'.repeat(38) + '╮');

    await resize(24, 80);
    expect(boxLines().map(line => line.length)).toEqual([80, 80, 80]);
  });

  test('click regions follow their component', async () => {
    const app = await mount(() => h(Col, () => [
      h(TextBox, () => 'word '.repeat(15).trim()),
      h(Button, { label: 'Go' })
    ]));
    const buttonY = () => app.clickMap.regions[0].screenY;
    expect(buttonY()).toBe(1);

    await resize(24, 40);

    expect(buttonY()).toBe(2);
  });

  test('the scroll offset stays within the content', async () => {
    const app = await mount(() => h(Col, () => Array.from({ length: 30 }, (_, i) => h(TextBox, () => `line ${i}`))));
    app.scrollToBottom();
    expect(app.viewport.scrollOffset).toBeGreaterThan(0);

    await resize(60, 80);

    expect(app.viewport.scrollOffset).toBe(0);
  });
});

describe('Animation', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('a Spinner repaints on each frame, while it is active', async () => {
    const active = ref(true);
    const mounting = mountApp(() => h(Spinner, { modelValue: active.value, interval: 50 }));
    jest.advanceTimersByTime(0);
    const app = await mounting;
    const nextFrame = async () => {
      jest.advanceTimersByTime(50);
      for (let i = 0; i < 20; i++) await Promise.resolve();
      return screenText(app).trim();
    };

    expect([screenText(app).trim(), await nextFrame(), await nextFrame()]).toEqual(SPINNER_FRAMES.dots.slice(1, 4));

    active.value = false;
    expect([await nextFrame(), await nextFrame()]).toEqual([SPINNER_FRAMES.dots[0], SPINNER_FRAMES.dots[0]]);

    active.value = true;
    await nextFrame();
    unmountApp(app);
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('Failures', () => {
  afterEach(() => {
    componentHandlerRegistry.handlers.delete('faulty');
  });

  test('a layout handler that throws is reported, and the app recovers', async () => {
    componentHandlerRegistry.register('faulty', {
      applyLayout(yogaNode, node) {
        if (node.props.fail) throw new Error('bad layout');
        return {};
      }
    });
    const fail = ref(false);
    const onError = mock(() => {});
    const app = await mountApp(() => h(Col, () => [
      h('faulty', { fail: fail.value }),
      h(TextBox, () => (fail.value ? 'broken' : 'fine'))
    ]), { onError });
    expect(onError).not.toHaveBeenCalled();

    fail.value = true;
    await nextTick();
    expect(onError.mock.calls.map(([error]) => error.message)).toEqual(['bad layout']);
    expect(screenText(app)).toContain('fine');

    fail.value = false;
    await nextTick();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(screenText(app)).toContain('fine');
  });
});

describe('Cleanup', () => {
  const INTERACTIVE = {
    Button: [Button, { label: 'Go' }],
    Checkbox: [Checkbox, { options }],
    Radiobox: [Radiobox, { options }],
    SelectInput: [SelectInput, { options }],
    Table: [Table, { headers: ['H'], rows: [['a']] }],
    Tabs: [Tabs, { tabs: options }],
    TextInput: [TextInput, { modelValue: '' }],
    VirtualList: [VirtualList, { count: 5, getItem: index => index, height: 2 }]
  };

  for (const [name, [component, props]] of Object.entries(INTERACTIVE)) {
    test(`a removed ${name} no longer receives any input`, async () => {
      const shown = ref(true);
      const app = await mountApp(() => (shown.value ? h(component, props) : h(TextBox, () => 'gone')));
      expect(app.inputManager.components.size).toBe(1);
      expect(app.inputManager.getFocusedId()).not.toBeNull();
      expect(app.clickRouter.handlers.size).toBe(1);
      expect(app.clickMap.regions).toHaveLength(1);

      shown.value = false;
      await nextTick();

      expect(app.inputManager.components.size).toBe(0);
      expect(app.inputManager.getFocusedId()).toBeNull();
      expect(app.clickRouter.handlers.size).toBe(0);
      expect(app.clickMap.regions).toHaveLength(0);
      expect(screenText(app).trim()).toBe('gone');
    });
  }

  test('unmounting the app removes its process listeners and restores the terminal', async () => {
    const events = ['exit', 'SIGTERM', 'SIGHUP', 'SIGWINCH', 'uncaughtException', 'unhandledRejection'];
    const listenerCounts = () => events.map(event => process.listenerCount(event));
    const before = listenerCounts();

    const app = await mountApp(() => h(TextBox, () => 'x'));
    expect(listenerCounts()).toEqual(before.map(count => count + 1));

    unmountApp(app);

    expect(listenerCounts()).toEqual(before);
    expect(app.rootContainer.children).toEqual([]);
    const written = getCapturedOutput().join('');
    expect(written.lastIndexOf('\x1b[?1049l')).toBeGreaterThan(written.lastIndexOf('\x1b[?1049h'));
    expect(written.lastIndexOf('\x1b[?25h')).toBeGreaterThan(written.lastIndexOf('\x1b[?25l'));
  });
});

describe('Input', () => {
  test('the wheel over a button does not press it', async () => {
    const onClick = mock(() => {});
    const app = await mountApp(() => h(Button, { label: 'Go', onClick }));

    app.inputManager.handleKeyPress('\x1b[<65;2;2M');
    app.inputManager.handleKeyPress('\x1b[<64;2;2M');

    expect(onClick).not.toHaveBeenCalled();
  });

  test('a click goes to the component under it, the wheel scrolls the page', async () => {
    const onFirst = mock(() => {});
    const onSecond = mock(() => {});
    const app = await mountApp(() => h(Col, () => [
      h(Button, { label: 'First', onClick: onFirst }),
      h(Button, { label: 'Second', onClick: onSecond }),
      ...Array.from({ length: 40 }, (_, i) => h(TextBox, () => `line ${i}`))
    ]));

    jest.useFakeTimers();
    try {
      // SGR mouse sequences: button; x; y (1-indexed)
      app.inputManager.handleKeyPress('\x1b[<0;2;5M');
      app.inputManager.handleKeyPress('\x1b[<0;2;5m');
      expect(onFirst).not.toHaveBeenCalled();
      expect(onSecond).toHaveBeenCalledTimes(1);
      expect(onSecond.mock.calls[0][0]).toMatchObject({ source: 'mouse', x: 2, y: 5 });

      app.inputManager.handleKeyPress('\x1b[<65;1;10M');
      jest.advanceTimersByTime(1000);
    } finally {
      jest.useRealTimers();
    }
    expect(app.viewport.scrollOffset).toBe(app.viewport.mouseWheelScrollLines);
  });

  test('Escape leaves the component, then keys scroll the page', async () => {
    const app = await mountApp(() => h(Col, () => [
      h(Button, { label: 'Go' }),
      ...Array.from({ length: 40 }, (_, i) => h(TextBox, () => `line ${i}`))
    ]));
    const scrollToBottom = spyOn(app, 'scrollToBottom');

    app.inputDispatcher.handle({ key: 'end' });
    expect(scrollToBottom).not.toHaveBeenCalled();

    app.inputDispatcher.handle({ key: 'escape' });
    expect(app.inputManager.getFocusedId()).toBeNull();
    app.inputDispatcher.handle({ key: 'end' });
    expect(app.viewport.scrollOffset).toBe(app.viewport.maxScrollOffset);
  });
});

describe('Clickable components inside a VirtualList', () => {
  test('get the clicks, and leave the wheel to the list', async () => {
    const onClick = mock(() => {});
    const app = await mountApp(() => h(VirtualList, { count: 20, getItem: index => index, height: 6, itemHeight: 3 }, {
      default: ({ index }) => h(Button, { label: `item ${index}`, onClick: () => onClick(index) })
    }));

    app.inputManager.handleKeyPress('\x1b[<0;3;5M');
    app.inputManager.handleKeyPress('\x1b[<0;3;5m');
    expect(onClick.mock.calls).toEqual([[1]]);

    app.inputManager.handleKeyPress('\x1b[<65;3;5M');
    await nextTick();
    expect(screenText(app)).not.toContain('item 0');
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(app.viewport.scrollOffset).toBe(0);
  });
});
