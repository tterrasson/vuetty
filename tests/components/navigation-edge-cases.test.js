/**
 * Navigation edge-case tests for interactive components:
 * - jumpToLast on empty lists must not set highlightedIndex to -1
 * - scrollOffset must be clamped when rows/options shrink
 * - navigation must not land on disabled items (Checkbox/Radiobox)
 */

import { describe, expect, mock, test } from 'bun:test';
import { nextTick, reactive } from 'vue';
import Checkbox from '../../src/components/Checkbox.js';
import Radiobox from '../../src/components/Radiobox.js';
import Table from '../../src/components/Table.js';
import Tabs from '../../src/components/Tabs.js';
import { VUETTY_INPUT_MANAGER_KEY, VUETTY_INSTANCE_KEY } from '../../src/core/vuettyKeys.js';
import { runSetup } from '../helpers/test-utils.js';

const mockInputManager = {
  registerComponent: mock(() => {}),
  unregisterComponent: mock(() => {}),
  setComponentDisabled: mock(() => {}),
  isFocused: mock(() => false),
  focus: mock(() => {})
};

const mockVuettyInstance = {
  registerClickHandler: mock(() => {}),
  unregisterClickHandler: mock(() => {})
};

const END = { key: 'end' };
const UP = { key: 'up' };
const DOWN = { key: 'down' };

function setupComponent(Component, props) {
  let handler = null;
  mockInputManager.registerComponent.mockImplementationOnce((id, fn) => {
    handler = fn;
  });
  const emit = mock(() => {});
  const render = runSetup(Component, props, { emit }, {
    [VUETTY_INPUT_MANAGER_KEY]: mockInputManager,
    [VUETTY_INSTANCE_KEY]: mockVuettyInstance
  });
  return { render, getHandler: () => handler, emit };
}

describe('Click handling', () => {
  for (const [name, Component, props] of [
    ['Table', Table, { headers: [], rows: [], height: 5, modelValue: null }],
    ['Checkbox', Checkbox, { options: [], modelValue: [], height: 5 }],
    ['Radiobox', Radiobox, { options: [], modelValue: null, height: 5 }],
    ['Tabs', Tabs, { tabs: [], modelValue: null }]
  ]) {
    test(`${name}: click handler registered on the instance focuses the component`, () => {
      mockVuettyInstance.registerClickHandler.mockClear();
      mockInputManager.focus.mockClear();
      setupComponent(Component, props);

      expect(mockVuettyInstance.registerClickHandler).toHaveBeenCalledTimes(1);
      const [id, handleClick] = mockVuettyInstance.registerClickHandler.mock.calls[0];
      handleClick({ action: 'left_click', x: 1, y: 1 });

      expect(mockInputManager.focus).toHaveBeenCalledWith(id);
    });
  }
});

describe('Empty list navigation (END key)', () => {
  test('Table: END on empty rows keeps highlightedIndex >= 0', () => {
    const { render, getHandler } = setupComponent(Table, {
      headers: [], rows: [], height: 5, modelValue: null
    });
    getHandler()(END);

    expect(render().props.highlightedIndex).toBe(0);
  });

  test('Checkbox: END on empty options keeps highlightedIndex >= 0', () => {
    const { render, getHandler } = setupComponent(Checkbox, {
      options: [], modelValue: [], height: 5
    });
    getHandler()(END);

    expect(render().props.highlightedIndex).toBe(0);
  });

  test('Radiobox: END on empty options keeps highlightedIndex >= 0', () => {
    const { render, getHandler } = setupComponent(Radiobox, {
      options: [], modelValue: null, height: 5
    });
    getHandler()(END);

    expect(render().props.highlightedIndex).toBe(0);
  });

  test('Tabs: END on empty tabs keeps highlightedIndex >= 0', () => {
    const { render, getHandler } = setupComponent(Tabs, {
      tabs: [], modelValue: null
    });
    getHandler()(END);

    expect(render().props.highlightedIndex).toBe(0);
  });
});

describe('Scroll offset clamping when data shrinks', () => {
  test('Table: clamps scrollOffset when rows shrink below viewport', async () => {
    const props = reactive({
      headers: ['C'],
      rows: Array.from({ length: 100 }, (_, i) => [`row${i}`]),
      height: 5,
      modelValue: null
    });
    const { render, getHandler } = setupComponent(Table, props);

    getHandler()(END);
    expect(render().props.scrollOffset).toBe(95);

    props.rows = Array.from({ length: 5 }, (_, i) => [`r${i}`]);
    await nextTick();

    expect(render().props.scrollOffset).toBe(0);
    expect(render().props.highlightedIndex).toBe(4);
  });

  test('Checkbox: clamps scrollOffset when options shrink', async () => {
    const props = reactive({
      options: Array.from({ length: 100 }, (_, i) => ({ label: `o${i}`, value: i })),
      modelValue: [],
      height: 5
    });
    const { render, getHandler } = setupComponent(Checkbox, props);

    getHandler()(END);
    expect(render().props.scrollOffset).toBe(95);

    props.options = [{ label: 'a', value: 'a' }];
    await nextTick();

    expect(render().props.scrollOffset).toBe(0);
  });

  test('Radiobox: clamps scrollOffset when options shrink', async () => {
    const props = reactive({
      options: Array.from({ length: 100 }, (_, i) => ({ label: `o${i}`, value: i })),
      modelValue: null,
      height: 5
    });
    const { render, getHandler } = setupComponent(Radiobox, props);

    getHandler()(END);
    expect(render().props.scrollOffset).toBe(95);

    props.options = [{ label: 'a', value: 'a' }];
    await nextTick();

    expect(render().props.scrollOffset).toBe(0);
  });
});

describe('Disabled item navigation (Checkbox/Radiobox)', () => {
  const disabledFirst = [
    { label: 'A', value: 'a', disabled: true },
    { label: 'B', value: 'b' }
  ];
  const disabledLast = [
    { label: 'A', value: 'a' },
    { label: 'B', value: 'b', disabled: true }
  ];
  // Plain-object props bypass Vue prop defaults, so direction must be explicit
  const vertical = { direction: 'vertical' };

  test('Checkbox: UP from index 1 with disabled item at 0 reverts highlight', () => {
    const { render, getHandler } = setupComponent(Checkbox, {
      options: disabledFirst, modelValue: [], height: 10, ...vertical
    });
    expect(render().props.highlightedIndex).toBe(1);

    getHandler()(UP);

    expect(render().props.highlightedIndex).toBe(1);
  });

  test('Checkbox: DOWN with disabled last item reverts highlight', () => {
    const { render, getHandler } = setupComponent(Checkbox, {
      options: disabledLast, modelValue: [], height: 10, ...vertical
    });
    getHandler()(DOWN);

    expect(render().props.highlightedIndex).toBe(0);
  });

  test('Radiobox: UP from index 1 with disabled item at 0 reverts highlight', () => {
    const { render, getHandler } = setupComponent(Radiobox, {
      options: disabledFirst, modelValue: null, height: 10, ...vertical
    });
    expect(render().props.highlightedIndex).toBe(1);

    getHandler()(UP);

    expect(render().props.highlightedIndex).toBe(1);
  });

  test('Radiobox: DOWN with disabled last item reverts highlight', () => {
    const { render, getHandler } = setupComponent(Radiobox, {
      options: disabledLast, modelValue: null, height: 10, ...vertical
    });
    getHandler()(DOWN);

    expect(render().props.highlightedIndex).toBe(0);
  });
});
