/**
 * Full pipeline tests: real Vue app, real layout engine, real renderer
 */

import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { h, ref } from 'vue';
import {
  Box, Button, Checkbox, Col, Markdown, ProgressBar, Radiobox, Row, SelectInput, Table, TextBox, TextInput, Vuetty
} from '../../src/index.js';
import { RenderHandler, renderHandlerRegistry } from '../../src/core/renderHandlers.js';
import { nextTick as settle, stripAnsi } from '../helpers/test-utils.js';

let vuetty = null;
let consoleError;

async function mount(render, options = {}) {
  vuetty = new Vuetty(options);
  // Never touch the real stdin
  vuetty.inputManager.enable = () => {};
  vuetty.createApp({ render });
  vuetty.mount();
  await settle();
  return vuetty;
}

const text = () => stripAnsi(vuetty.getOutput());

beforeEach(() => {
  consoleError = spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vuetty?.unmount();
  vuetty = null;
  renderHandlerRegistry.unregister('faulty');
  consoleError.mockRestore();
});

describe('Mounted app', () => {
  test('renders, then unmounts without rendering on released resources', async () => {
    await mount(() => h(Box, () => h(TextBox, () => 'hello')));
    expect(text()).toContain('hello');

    vuetty.unmount();
    vuetty = null;
    await settle();

    expect(consoleError).not.toHaveBeenCalled();
  });

  test('stacks the children of an element without render handler', async () => {
    await mount(() => h('unknown', [h(TextBox, () => 'one'), h(TextBox, () => 'two')]));

    expect(text().split('\n').map(line => line.trim())).toEqual(['one', 'two', '']);
  });

  test('keeps inline content on one line', async () => {
    await mount(() => h(TextBox, () => ['a ', h(TextBox, () => 'b'), ' c']));

    expect(text().trim()).toBe('a b c');
  });

  test('SelectInput renders primitive options', async () => {
    await mount(() => h(SelectInput, { options: ['alpha', 2] }));

    expect(text()).toContain('alpha');
    expect(text()).toMatch(/│\s+2\s/);
    expect(text()).not.toContain('undefined');
  });

  test('Button uses the bold flag of its variant unless overridden', async () => {
    const boldLabel = /\x1b\[1m[^\n]*Go/;

    await mount(() => h(Box, () => [
      // Takes the initial focus, which also makes labels bold
      h(Button, { label: 'First' }),
      h(Button, { label: 'Go', variant: 'primary' })
    ]));
    expect(vuetty.getOutput()).toMatch(boldLabel);
    vuetty.unmount();

    await mount(() => h(Box, () => [
      h(Button, { label: 'First' }),
      h(Button, { label: 'Go', variant: 'primary', bold: false })
    ]));
    expect(vuetty.getOutput()).not.toMatch(boldLabel);
  });

  test('Table applies stripedColor and hex border colors', async () => {
    await mount(() => h(Table, {
      headers: ['H'], rows: [['a'], ['b']], height: 2, disabled: true,
      stripedColor: '#010203', color: '#040506'
    }));

    expect(vuetty.getOutput()).toContain('\x1b[48;2;1;2;3m');
    expect(vuetty.getOutput()).toContain('\x1b[38;2;4;5;6m┌');
  });

  for (const [name, component] of Object.entries({ Checkbox, Radiobox, SelectInput })) {
    const borderWidth = () => text().match(/┌─+┐/)?.[0].length;
    const list = (props) => h(component, { options: ['alpha', 'beta'], disabled: true, ...props });

    test(`${name}: labels too long for the parent are truncated inside its borders`, async () => {
      const options = ['short', 'x'.repeat(60)];

      await mount(() => h(Box, { width: 40 }, () => list({ options })));
      expect(borderWidth()).toBe(38);
      expect(text().split('\n').filter(line => line.includes('xx'))).toHaveLength(1);
      vuetty.unmount();

      await mount(() => h(Box, { width: 40 }, () => h(Col, () => list({ options }))));
      expect(borderWidth()).toBe(38);
    });

    test(`${name}: is drawn as wide as its layout`, async () => {
      for (const props of [{}, { width: 20 }]) {
        await mount(() => h(Row, () => [list(props), h(TextBox, () => 'next')]));
        const [node] = vuetty.rootContainer.children[0].children;

        expect(borderWidth()).toBe(node.cachedLayoutMetrics.width);
        if (props.width) expect(borderWidth()).toBe(props.width);
        vuetty.unmount();
      }
    });
  }

  test('ProgressBar keeps its default width inside a Row when width is omitted', async () => {
    await mount(() => h(Row, () => h(ProgressBar, { value: 50 })));

    expect(text()).toContain('█'.repeat(20) + '░'.repeat(20));
  });

  test('Markdown resolves percentage width at the root', async () => {
    await mount(() => h(Markdown, { content: 'word '.repeat(20).trim(), width: '50%' }));

    const maxLine = Math.max(...text().split('\n').map(line => line.length));
    expect(maxLine).toBeLessThanOrEqual(40);
  });

  test('Table without height only scrolls past its default height', async () => {
    await mount(() => h(Table, { headers: ['H'], rows: [['first'], ['second'], ['third']] }));

    vuetty.inputManager.handleKeyPress('\x1b[B');
    await settle();

    expect(text()).toContain('first');
  });

  test('Checkbox renders and selects primitive options', async () => {
    const onChange = mock(() => {});
    await mount(() => h(Checkbox, { options: ['alpha', 'beta'], modelValue: ['beta'], onChange }));

    expect(text()).toContain('[ ] alpha');
    expect(text()).toContain('[✓] beta');

    vuetty.inputManager.handleKeyPress(' ');
    expect(onChange).toHaveBeenCalledWith(['beta', 'alpha']);
  });

  test('Markdown keeps the words after a hard line break together', async () => {
    await mount(() => h(Box, { width: 30, border: false }, () => h(Markdown, { content: '**b**  \nbreak after' })));

    expect(text().split('\n').map(line => line.trim()).filter(Boolean)).toEqual(['b', 'break after']);
  });

  test('Radiobox follows the width provided by its parent', async () => {
    const width = ref(40);
    const options = [{ label: 'x'.repeat(60), value: 1 }];
    await mount(() => h(Box, { width: width.value }, () => h(Radiobox, { options, disabled: true })));
    const radioWidth = () => text().match(/┌─+┐/)[0].length;
    expect(radioWidth()).toBe(38);

    width.value = 30;
    await settle();

    expect(radioWidth()).toBe(28);
  });

  test('Markdown table borders stay aligned when a cell is truncated', async () => {
    const { renderTable } = await import('../../src/utils/markdownRenderer.js');
    const cell = (value) => ({ tokens: [{ text: value }] });
    const vnodes = renderTable(
      { header: [cell('Name'), cell('Description')], rows: [[cell('ab'), cell('a very long description')]] },
      { TextBox, Newline: 'newline' }, {}, 24
    );
    const lines = vnodes
      .map(vnode => vnode.type === 'newline' ? '\n' : vnode.children.default())
      .join('')
      .split('\n');

    expect(lines.join('')).toContain('…');
    expect(new Set(lines.map(line => line.length)).size).toBe(1);
  });
});

describe('Components outside a Vuetty app', () => {
  for (const [name, component, props] of [
    ['Button', Button, { label: 'x' }],
    ['TextInput', TextInput, { modelValue: '' }]
  ]) {
    test(`${name} sets up without injected services`, async () => {
      const { createApp } = await import('vue');
      const setup = () => createApp({}).runWithContext(() =>
        component.setup(props, { emit: () => {}, slots: {} })
      );

      expect(setup).not.toThrow();
    });
  }
});

describe('Render errors', () => {
  function registerFaulty() {
    renderHandlerRegistry.register('faulty', new class extends RenderHandler {
      render(ctx) {
        if (ctx.props.fail) throw new Error('boom');
        return 'recovered';
      }
    }());
  }

  test('are reported to onError, and the next update renders again', async () => {
    registerFaulty();
    const onError = mock(() => {});
    const fail = ref(true);

    await mount(() => h('faulty', { fail: fail.value }), { onError });

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0].message).toBe('boom');

    fail.value = false;
    await settle();

    expect(text().trim()).toBe('recovered');
  });

  test('are logged once by default when they repeat', async () => {
    registerFaulty();
    await mount(() => h('faulty', { fail: true }));

    vuetty.scheduleRender();
    await settle();

    expect(consoleError).toHaveBeenCalledTimes(1);
  });
});

describe('Vuetty options and reporting', () => {
  test('debugServer accepts a boolean', () => {
    expect(new Vuetty({ debugServer: true }).debug.config).toEqual({ enabled: true });
    expect(new Vuetty({ debugServer: false }).debug.config).toEqual({ enabled: false });
    expect(new Vuetty({ debugServer: { enabled: true, port: 1 } }).debug.config)
      .toEqual({ enabled: true, port: 1 });
  });

  test('input changes schedule a single render pass', async () => {
    await mount(() => h(TextBox, () => 'x'));
    const computeLayout = spyOn(vuetty.layoutEngine, 'computeLayout');

    vuetty.inputManager.onInputChange();
    vuetty.inputManager.onInputChange();
    await settle();

    expect(computeLayout).toHaveBeenCalledTimes(1);
  });

  test('a failure to register global components is reported without debug server', () => {
    const instance = new Vuetty();
    instance.app = { component: () => { throw new Error('nope'); } };

    instance.registerGlobalComponents();

    expect(consoleError).toHaveBeenCalledTimes(1);
  });
});
