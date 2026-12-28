/**
 * The layout predicts the height of components that draw themselves:
 * whatever their state, it must be the number of lines they render.
 */

import { afterEach, describe, expect, test } from 'bun:test';
import { h } from 'vue';
import {
  Box, Button, Checkbox, Col, Radiobox, Row, SelectInput, Table, TextBox, TextInput, Tree, VirtualList
} from '../../src/index.js';
import { findNode, mountApp, screenText, unmountApps } from '../helpers/mount.js';

afterEach(unmountApps);

const options = ['alpha', 'beta'];
const manyOptions = Array.from({ length: 15 }, (_, i) => `item ${i}`);
const table = { headers: ['H'], rows: [['a'], ['b']], height: 2 };

const LIST_STATES = {
  'focused': [{ options }, 5],
  'without hint': [{ options, hint: false }, 4],
  'with an empty hint': [{ options, hint: '' }, 4],
  'disabled': [{ options, disabled: true }, 4],
  'with a label': [{ options, label: 'Pick', disabled: true }, 5],
  'scrollable': [{ options: manyOptions, height: 5, disabled: true }, 8],
  'without options': [{ options: [] }, 3]
};

const CHOICE_STATES = {
  ...LIST_STATES,
  'horizontal': [{ options, direction: 'horizontal' }, 2],
  'horizontal, disabled, with a label': [{ options, direction: 'horizontal', label: 'Pick', disabled: true }, 2],
  'horizontal, wrapped': [{ options: manyOptions, direction: 'horizontal', disabled: true }, 3],
  'horizontal, with its own width': [{ options, direction: 'horizontal', width: 12, disabled: true }, 2],
  'horizontal, without options': [{ options: [], direction: 'horizontal' }, 1]
};

const CASES = {
  image: [(props) => h('image', props), {
    'loaded': [{ imageData: 'a\nb\nc', imageLines: 3 }, 3]
  }],
  tree: [Tree, {
    'nested': [{ data: [{ name: 'r', children: [{ name: 'a' }, { name: 'b', children: [{ name: 'c' }] }] }, { name: 'z' }] }, 5],
    'with missing nodes': [{ data: [{ name: 'r', children: [null, { name: 'a' }] }, undefined] }, 2],
    'empty': [{ data: [] }, 1]
  }],
  virtuallist: [VirtualList, {
    'longer than its height': [{ count: 50, getItem: index => `item ${index}`, height: 4 }, 4],
    'shorter than its height': [{ count: 1, getItem: index => `item ${index}`, height: 4 }, 4],
    'with tall items': [{ count: 9, getItem: index => `item ${index}`, height: 6, itemHeight: 2 }, 6],
    'empty': [{ count: 0, height: 3 }, 3]
  }],
  button: [Button, {
    'alone': [{ label: 'Go' }, 3],
    'without label': [{}, 3],
    'full width': [{ label: 'Go', fullWidth: true }, 3],
    'with a wrapped label': [{ label: 'one two three', width: 10 }, 5]
  }],
  checkbox: [Checkbox, CHOICE_STATES],
  radiobox: [Radiobox, CHOICE_STATES],
  selectinput: [SelectInput, LIST_STATES],
  table: [Table, {
    'focused': [table, 7],
    'without hint': [{ ...table, hint: false }, 6],
    'disabled': [{ ...table, disabled: true }, 6]
  }],
  textinput: [TextInput, {
    'focused': [{ multiline: true, autoResize: false, rows: 2 }, 5],
    'without hint': [{ multiline: true, autoResize: false, rows: 2, hint: false }, 4],
    'disabled': [{ multiline: true, autoResize: false, rows: 2, disabled: true }, 4]
  }]
};

for (const [type, [component, states]] of Object.entries(CASES)) {
  describe(type, () => {
    for (const [state, [props, height]] of Object.entries(states)) {
      test(`${state}: ${height} lines`, async () => {
        const app = await mountApp(() => h(Col, () => [
          h(component, props),
          h(TextBox, () => 'NEXT')
        ]));

        expect(findNode(app.rootContainer, type).cachedLayoutMetrics.height).toBe(height);
        expect(screenText(app).split('\n').findIndex(line => line.startsWith('NEXT'))).toBe(height);
      });
    }
  });
}

test('a list is as wide as its longest label, borders included', async () => {
  const label = 'x'.repeat(30);

  for (const [component, type, overhead] of [
    [Checkbox, 'checkbox', 8], [Radiobox, 'radiobox', 8], [SelectInput, 'selectinput', 6]
  ]) {
    const app = await mountApp(() => h(component, { options: ['short', label] }));

    expect(findNode(app.rootContainer, type).cachedLayoutMetrics.width).toBe(30 + overhead);
    expect(screenText(app)).toContain(label);
  }
});

describe('in a row', () => {
  const next = () => h(Box, () => h(TextBox, () => 'NEXT'));

  test('a horizontal list takes the width of its options', async () => {
    const app = await mountApp(() => h(Row, () => [
      h(Box, () => h(Checkbox, { options, direction: 'horizontal', disabled: true })),
      next()
    ]));

    expect(screenText(app).split('\n')[1]).toStartWith('│[ ] alpha  [ ] beta││NEXT');
  });

  test('a horizontal list wraps to the width it is given', async () => {
    const app = await mountApp(() => h(Row, () => [
      h(Checkbox, { options: manyOptions, direction: 'horizontal', disabled: true, flex: '1' }),
      h(Box, { flex: '1' }, () => h(TextBox, () => 'NEXT'))
    ]));
    const lines = screenText(app).trimEnd().split('\n');

    const { width, height } = findNode(app.rootContainer, 'checkbox').cachedLayoutMetrics;

    // It would only take 3 lines over the whole terminal
    expect(width).toBeLessThanOrEqual(40);
    expect(height).toBe(5);
    expect(lines).toHaveLength(5);
  });
});
