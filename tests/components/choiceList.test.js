/**
 * Tests for Checkbox and Radiobox: the same list of choices, with other marks
 * and another kind of model
 */

import { afterEach, describe, expect, mock, test } from 'bun:test';
import chalk from 'chalk';
import { h, ref } from 'vue';
import Checkbox, { renderCheckbox } from '../../src/components/Checkbox.js';
import Radiobox, { renderRadiobox } from '../../src/components/Radiobox.js';
import { nextTick, setMockTerminalSize, stripAnsi } from '../helpers/test-utils.js';
import { mountApp, pressKey, screenText, unmountApps } from '../helpers/mount.js';

afterEach(unmountApps);

const options = [
  { label: 'Option 1', value: 'opt1' },
  { label: 'Option 2', value: 'opt2' },
  { label: 'Option 3', value: 'opt3' }
];

const VARIANTS = [
  {
    name: 'Checkbox', component: Checkbox, render: renderCheckbox,
    checked: '[✓]', unchecked: '[ ]', action: 'toggle',
    model: (value) => [value], emptyModels: [[], undefined]
  },
  {
    name: 'Radiobox', component: Radiobox, render: renderRadiobox,
    checked: '(●)', unchecked: '( )', action: 'select',
    model: (value) => value, emptyModels: [null, undefined]
  }
];

describe.each(VARIANTS)('$name', ({ component, render, checked, unchecked, action, model, emptyModels }) => {
  const hintFor = (arrows) => `${arrows} Navigate • Space/Enter to ${action} • Tab to next field`;
  const lines = (props) => stripAnsi(render({ options, ...props })).split('\n');

  describe('vertical list', () => {
    test('draws one option per row inside a border', () => {
      expect(lines({ modelValue: model('opt2') })).toEqual([
        '┌──────────────────────────┐',
        `│ ${unchecked} Option 1             │`,
        `│ ${checked} Option 2             │`,
        `│ ${unchecked} Option 3             │`,
        '└──────────────────────────┘'
      ]);
    });

    test('draws its label above and its hint below', () => {
      const output = lines({ label: 'Pick:', isFocused: true });

      expect(output[0]).toBe('Pick:');
      expect(output[1]).toStartWith('┌');
      expect(output.at(-1)).toBe(hintFor('↑↓'));
    });

    test('widens to the longest label', () => {
      const output = lines({ options: [{ label: 'x'.repeat(30), value: 1 }, { label: '日本語', value: 2 }] });

      expect(output.map(line => Bun.stringWidth(line))).toEqual([38, 38, 38, 38]);
    });

    test('truncates the labels to the given width', () => {
      const output = lines({ options: [{ label: 'A very long label', value: 1 }], width: 14 });

      expect(output.map(line => line.length)).toEqual([16, 16, 16]);
      expect(output[1]).toStartWith(`│ ${unchecked} A ver`);
      expect(output[1]).not.toContain('label');
    });

    test('says when there is no option', () => {
      expect(lines({ options: [] })[1]).toBe('│ No options           │');
    });
  });

  describe('scrolling', () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ label: `Item ${i + 1}`, value: i }));
    const labels = (output) => output.map(line => line.match(/Item \d+/)?.[0]).filter(Boolean);

    test('only draws the visible options, and where they are', () => {
      const output = lines({ options: many, scrollOffset: 5, height: 3 });

      expect(labels(output)).toEqual(['Item 6', 'Item 7', 'Item 8']);
      expect(output.at(-1)).toMatch(/^\[\d+% - showing 6-8 of 15\]$/);
    });

    test('keeps its height past the last option', () => {
      const output = lines({ options: many, scrollOffset: 14, height: 3 });

      expect(labels(output)).toEqual(['Item 15']);
      expect(output.filter(line => line.startsWith('│'))).toHaveLength(3);
    });

    test('has no indicator when everything is visible', () => {
      expect(lines({ height: 10 }).join('\n')).not.toContain('showing');
    });
  });

  describe('horizontal list', () => {
    test('draws the options side by side, without border', () => {
      expect(lines({ direction: 'horizontal', modelValue: model('opt2') })).toEqual([
        `${unchecked} Option 1  ${checked} Option 2  ${unchecked} Option 3`
      ]);
      expect(lines({ direction: 'horizontal', itemSpacing: 4 })[0]).toContain('Option 1    ' + unchecked);
    });

    test('wraps to its width, or to the terminal', () => {
      const expected = [`${unchecked} Option 1  ${unchecked} Option 2`, `${unchecked} Option 3`];
      expect(lines({ direction: 'horizontal', width: 30 })).toEqual(expected);

      setMockTerminalSize(24, 30);
      expect(lines({ direction: 'horizontal' })).toEqual(expected);
    });

    test('has its own hint, and its label above', () => {
      const output = lines({ direction: 'horizontal', label: 'Pick:', isFocused: true });

      expect(output[0]).toBe('Pick:');
      expect(output.at(-1)).toBe(hintFor('←→'));
    });

    test('says when there is no option', () => {
      expect(lines({ direction: 'horizontal', options: [] })[0]).toBe('No options');
    });
  });

  describe('selection', () => {
    const markedLabels = (props) => lines(props)
      .filter(line => line.includes(checked))
      .map(line => line.match(/Option \d/)[0]);

    test('nothing is marked without a model, or for an unknown value', () => {
      for (const modelValue of [...emptyModels, model('nope')]) {
        expect(markedLabels({ modelValue })).toEqual([]);
      }
    });

    test('values are compared strictly', () => {
      const numbers = [{ label: 'Option 1', value: 1 }, { label: 'Option 2', value: '1' }];

      expect(markedLabels({ options: numbers, modelValue: model(1) })).toEqual(['Option 1']);
      expect(markedLabels({ options: numbers, modelValue: model('1') })).toEqual(['Option 2']);
    });
  });

  describe('styles', () => {
    // One option per color, none of them being a default one
    const styled = (props) => render({
      options: [...options, { label: 'Off', value: 'off', disabled: true }],
      modelValue: model('opt2'),
      focusColor: '#010101', selectedColor: '#020202', highlightColor: '#030303', borderColor: '#040404',
      ...props
    });
    const highlight = chalk.hex('#030303').bold.inverse('Option 1'.padEnd(20));

    test('the highlighted option is only styled while focused and enabled', () => {
      expect(styled({ isFocused: true })).toContain(highlight);
      expect(styled({ isFocused: false })).not.toContain('\x1b[7m');
      expect(styled({ isFocused: true, disabled: true })).not.toContain('\x1b[7m');
    });

    test('an index out of bounds highlights nothing', () => {
      for (const highlightedIndex of [-1, 10]) {
        expect(styled({ isFocused: true, highlightedIndex })).not.toContain('\x1b[7m');
      }
    });

    test('the selected option takes the selected color, along with its mark', () => {
      const selected = chalk.hex('#020202').bold;

      expect(styled()).toContain(`${selected(checked)} ${selected('Option 2'.padEnd(20))}`);
    });

    test('a disabled option is dim', () => {
      expect(styled()).toContain(`${unchecked} ${chalk.dim('Off'.padEnd(20))}`);
    });

    test('the border takes the focus color', () => {
      const top = '┌' + '─'.repeat(26) + '┐';

      expect(styled()).toStartWith(chalk.hex('#040404')(top));
      expect(styled({ isFocused: true })).toStartWith(chalk.hex('#010101').bold(top));
      expect(styled({ isFocused: true, disabled: true })).toStartWith(chalk.hex('#040404')(top));
    });

    test('the label is bold while focused, the hint is dim', () => {
      const focused = render({ options, label: 'Pick:', isFocused: true });

      expect(focused).toStartWith(chalk.bold('Pick:'));
      expect(focused).toEndWith(chalk.dim(hintFor('↑↓')));
      expect(render({ options, label: 'Pick:' })).toStartWith('Pick:\n');
    });
  });

  describe('hint', () => {
    test.each(['vertical', 'horizontal'])('%s: can be replaced or hidden', (direction) => {
      const props = { direction, isFocused: true };

      expect(lines({ ...props, hint: 'Custom hint' }).at(-1)).toBe('Custom hint');
      for (const hint of [false, '']) {
        expect(lines({ ...props, hint })).toEqual(lines({ direction }));
      }
    });

    test('is not shown when disabled', () => {
      expect(lines({ isFocused: true, disabled: true }).join('\n')).not.toContain('Navigate');
    });
  });

  describe('mounted', () => {
    test('keys move the highlight and select, following v-model', async () => {
      const value = ref(emptyModels[0]);
      const onChange = mock(() => {});
      const app = await mountApp(() => h(component, {
        options,
        modelValue: value.value,
        'onUpdate:modelValue': (next) => { value.value = next; },
        onChange
      }));

      await pressKey(app, '\x1b[B');
      await pressKey(app, ' ');

      expect(value.value).toEqual(model('opt2'));
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(screenText(app)).toContain(`${checked} Option 2`);
    });

    test('left and right move the highlight of a horizontal list', async () => {
      const onChange = mock(() => {});
      const app = await mountApp(() => h(component, { options, direction: 'horizontal', onChange }));

      await pressKey(app, '\x1b[C');
      await pressKey(app, '\x1b[C');
      await pressKey(app, '\x1b[D');
      await pressKey(app, '\r');

      expect(onChange).toHaveBeenCalledWith(model('opt2'));
    });

    test('disabling it takes the focus and ignores the keys', async () => {
      const disabled = ref(false);
      const onChange = mock(() => {});
      const app = await mountApp(() => h(component, { options, disabled: disabled.value, onChange }));

      disabled.value = true;
      await nextTick();
      await pressKey(app, ' ');

      expect(app.inputManager.getFocusedId()).toBeNull();
      expect(onChange).not.toHaveBeenCalled();
    });
  });
});

test('Checkbox: several options can be selected, and unselected', async () => {
  const value = ref(['opt1', 'opt3']);
  const app = await mountApp(() => h(Checkbox, {
    options, modelValue: value.value, 'onUpdate:modelValue': (next) => { value.value = next; }
  }));
  expect(screenText(app).match(/\[✓\]/g)).toHaveLength(2);

  await pressKey(app, ' ');

  expect(value.value).toEqual(['opt3']);
  expect(screenText(app).match(/\[✓\]/g)).toHaveLength(1);
});

test('Radiobox: selecting an option replaces the previous one', async () => {
  const value = ref('opt1');
  const app = await mountApp(() => h(Radiobox, {
    options, modelValue: value.value, 'onUpdate:modelValue': (next) => { value.value = next; }
  }));

  await pressKey(app, '\x1b[B');
  await pressKey(app, ' ');

  expect(value.value).toBe('opt2');
  expect(screenText(app).match(/\(●\) Option \d/g)).toEqual(['(●) Option 2']);
});
