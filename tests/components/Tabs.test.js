/**
 * Tests for Tabs component
 */

import { afterEach, describe, expect, mock, test } from 'bun:test';
import chalk from 'chalk';
import { h, ref } from 'vue';
import { Box, Button, Col, Tabs, TextBox } from '../../src/index.js';
import { renderTabs } from '../../src/components/Tabs.js';
import { nextTick, stripAnsi } from '../helpers/test-utils.js';
import { mountApp, pressKey, screenText, unmountApps } from '../helpers/mount.js';

afterEach(unmountApps);

const tabs = [
  { label: 'One', value: 'one' },
  { label: 'Two', value: 'two' },
  { label: 'Three', value: 'three' }
];

describe('renderTabs', () => {
  const lines = (props, panel) => stripAnsi(renderTabs({ tabs, ...props }, panel)).split('\n');

  test('underlines the active tab', () => {
    expect(lines({ activeIndex: 1 }).slice(0, 2)).toEqual([
      ' One  │  Two  │  Three ',
      '        ─────          '
    ]);
  });

  test('measures wide labels', () => {
    const [bar, underline] = lines({ tabs: [{ label: '日本', value: 1 }, { label: 'b', value: 2 }], activeIndex: 1 });

    expect(Bun.stringWidth(underline)).toBe(Bun.stringWidth(bar));
    expect(underline.trim()).toBe('───');
  });

  test('draws the panel in a box, unless panelBorder is false', () => {
    expect(lines({ width: 12, panelPadding: 0 }, 'Panel').slice(2)).toEqual([
      '╭──────────╮',
      '│Panel     │',
      '╰──────────╯'
    ]);
    expect(lines({ width: 12, panelBorderStyle: 'square' }, 'Panel')[2]).toStartWith('┌');
    expect(lines({ panelBorder: false }, 'Panel').slice(2)).toEqual(['Panel']);
  });

  test('styles each state of a tab', () => {
    const render = (props) => renderTabs({
      tabs: [...tabs, { label: 'Off', value: 'off', disabled: true }],
      highlightedIndex: 0, activeIndex: 1, activeColor: 'red', highlightColor: 'magenta', ...props
    }).split('\n');

    const [bar, underline] = render({ isFocused: true });
    expect(bar).toBe([
      chalk.magenta.bold.inverse(' One '),
      chalk.red.bold(' Two '),
      ' Three ',
      chalk.dim(' Off ')
    ].join(chalk.dim(' │ ')));
    expect(underline).toContain(chalk.red('─────'));

    // Highlighted while focused and enabled only
    expect(render({ isFocused: false })[0]).toStartWith(' One ');
    expect(render({ isFocused: true, disabled: true })[0]).toStartWith(' One ');
  });

  test('the panel border takes the focus color', () => {
    const border = (props) => renderTabs(
      { tabs, width: 12, color: '#010203', focusColor: '#040506', ...props }, 'Panel'
    ).split('\n')[2];

    expect(border({ isFocused: false })).toContain('\x1b[38;2;1;2;3m');
    expect(border({ isFocused: true })).toContain('\x1b[38;2;4;5;6m');
    expect(border({ isFocused: true, disabled: true })).toContain('\x1b[38;2;1;2;3m');
  });

  test('shows its hint while focused', () => {
    const props = { isFocused: true };

    expect(lines(props).at(-1)).toBe('←→ Navigate tabs • Enter to select • Tab to next field');
    expect(lines({ ...props, hint: 'Custom' }).at(-1)).toBe('Custom');
    for (const hidden of [{ isFocused: false }, { ...props, disabled: true }, { ...props, hint: false }]) {
      expect(lines(hidden)).toHaveLength(3);
    }
  });

  test('renders without any tab', () => {
    expect(lines({ tabs: [] })).toEqual(['', '', '']);
  });
});

describe('Tabs in an app', () => {
  /** Tabs with v-model; the panel shows the active tab */
  async function mountTabs(props = {}, initial = 'one') {
    const value = ref(initial);
    const onChange = mock(() => {});
    const app = await mountApp(() => h(Tabs, {
      tabs,
      modelValue: value.value,
      'onUpdate:modelValue': (next) => { value.value = next; },
      onChange,
      ...props
    }, { default: ({ activeTab }) => h(TextBox, () => `panel ${activeTab}`) }));

    return { app, value, onChange };
  }

  /** Click with the left button (1-indexed coordinates) */
  async function click(app, x, y) {
    app.inputManager.handleKeyPress(`\x1b[<0;${x};${y}M`);
    app.inputManager.handleKeyPress(`\x1b[<0;${x};${y}m`);
    await nextTick();
  }

  test('the panel follows the model', async () => {
    const { app, value } = await mountTabs();
    expect(screenText(app)).toContain('panel one');

    value.value = 'three';
    await nextTick();

    expect(screenText(app)).toContain('panel three');
    expect(screenText(app).split('\n')[1].indexOf('─')).toBe(16);
  });

  test('without a model, the first enabled tab is active', async () => {
    const { app } = await mountTabs({ tabs: [{ label: 'Off', value: 'off', disabled: true }, 'primitive'] }, null);

    expect(screenText(app)).toContain('panel primitive');
  });

  test('an unknown value falls back to the first tab', async () => {
    const { app } = await mountTabs({}, 'nope');

    expect(screenText(app)).toContain('panel one');
  });

  test('arrows move the highlight, Enter selects', async () => {
    const { app, value, onChange } = await mountTabs();

    await pressKey(app, '\x1b[C');
    expect(value.value).toBe('one');
    expect(app.getOutput().split('\n')[0]).toMatch(/\x1b\[7m Two /);

    await pressKey(app, '\r');
    expect(value.value).toBe('two');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screenText(app)).toContain('panel two');
  });

  test('arrows skip the disabled tabs', async () => {
    const { app, value } = await mountTabs({ tabs: [tabs[0], { ...tabs[1], disabled: true }, tabs[2]] });

    await pressKey(app, '\x1b[C');
    await pressKey(app, '\r');

    expect(value.value).toBe('three');
  });

  test('a click selects the tab under the pointer', async () => {
    const { app, value } = await mountTabs();

    await click(app, 9, 1);
    expect(value.value).toBe('two');

    await click(app, 24, 1); // right after the last tab
    await click(app, 7, 1); // separator
    await click(app, 1, 2); // underline
    expect(value.value).toBe('two');

    await click(app, 23, 1);
    expect(value.value).toBe('three');
  });

  test('a click on a disabled tab does nothing', async () => {
    const { app, value, onChange } = await mountTabs({ tabs: [tabs[0], { ...tabs[1], disabled: true }] });

    await click(app, 9, 1);

    expect(value.value).toBe('one');
    expect(onChange).not.toHaveBeenCalled();
  });

  test('clicks are relative to the position of the component', async () => {
    const value = ref('one');
    const app = await mountApp(() => h(Col, () => [
      h(TextBox, () => 'title'),
      h(Box, () => h(Tabs, {
        tabs, modelValue: value.value, 'onUpdate:modelValue': (next) => { value.value = next; }
      }))
    ]));

    await click(app, 10, 3);

    expect(value.value).toBe('two');
  });

  test('disabled tabs ignore the keyboard and the mouse', async () => {
    const { app, value } = await mountTabs({ disabled: true });

    await pressKey(app, '\x1b[C');
    await pressKey(app, '\r');
    await click(app, 9, 1);

    expect(value.value).toBe('one');
    expect(app.inputManager.getFocusedId()).toBeNull();
  });

  test('the regions of the panel components are where they are drawn', async () => {
    const app = await mountApp(() => h(Tabs, { tabs }, () => h(Button, { label: 'Go' })));
    const lines = screenText(app).split('\n');
    const y = lines.findIndex(line => line.includes('Go')) - 1;

    expect(app.clickMap.regions.find(region => region.nodeType === 'button'))
      .toMatchObject({ x: lines[y].lastIndexOf('╭'), screenY: y });
  });

  test('the components of the panel are clickable', async () => {
    const onClick = mock(() => {});
    const app = await mountApp(() => h(Tabs, { tabs }, () => h(Button, { label: 'Go', onClick })));
    const [line, column] = screenText(app).split('\n')
      .map((text, y) => [y, text.indexOf('Go')])
      .find(([, x]) => x >= 0);

    await click(app, column + 1, line + 1);

    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
