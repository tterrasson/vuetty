import { beforeEach, describe, expect, mock, test } from 'bun:test';
import { computed, nextTick, ref } from 'vue';
import { useNavigableList } from '../../src/composables/useNavigableList.js';
import { VUETTY_INPUT_MANAGER_KEY, VUETTY_INSTANCE_KEY } from '../../src/core/vuettyKeys.js';
import { mountComposable } from '../helpers/test-utils.js';

const focusedId = ref(null);

const mockInputManager = {
  registerComponent: mock(() => {}),
  unregisterComponent: mock(() => {}),
  setComponentDisabled: mock(() => {}),
  isFocused: mock((id) => focusedId.value === id),
  focus: mock(() => {})
};

const mockVuettyInstance = {
  registerClickHandler: mock(() => {}),
  unregisterClickHandler: mock(() => {})
};

function createHarness(options = {}) {
  const itemsRef = ref(options.items ?? [
    { value: 'a', label: 'Alpha', disabled: false },
    { value: 'b', label: 'Beta', disabled: false },
    { value: 'c', label: 'Gamma', disabled: false }
  ]);
  const heightRef = ref(options.height ?? 2);
  const modelValueRef = ref(options.modelValue ?? null);
  const disabledRef = ref(options.disabled ?? false);
  const multipleRef = ref(options.multiple ?? false);
  const componentId = options.componentId ?? 'navigable-list-1';
  const emitted = [];

  const emit = (event, payload) => {
    emitted.push({ event, payload });
    if (event === 'update:modelValue') {
      modelValueRef.value = payload;
    }
  };

  const { result: api, unmount } = mountComposable(() => useNavigableList({
    items: computed(() => itemsRef.value),
    height: computed(() => heightRef.value),
    modelValue: computed(() => modelValueRef.value),
    emit,
    componentId,
    disabled: computed(() => disabledRef.value),
    multiple: computed(() => multipleRef.value),
    ...options.config
  }), {
    [VUETTY_INPUT_MANAGER_KEY]: mockInputManager,
    [VUETTY_INSTANCE_KEY]: mockVuettyInstance
  });

  return {
    api,
    itemsRef,
    heightRef,
    modelValueRef,
    disabledRef,
    multipleRef,
    emitted,
    componentId,
    unmount
  };
}

describe('useNavigableList', () => {
  beforeEach(() => {
    focusedId.value = null;
    mockInputManager.registerComponent.mockClear();
    mockInputManager.unregisterComponent.mockClear();
    mockInputManager.setComponentDisabled.mockClear();
    mockInputManager.isFocused.mockClear();
    mockInputManager.focus.mockClear();
    mockVuettyInstance.registerClickHandler.mockClear();
    mockVuettyInstance.unregisterClickHandler.mockClear();
  });

  test('registers with input manager and click manager on init', () => {
    const { componentId } = createHarness();

    expect(mockInputManager.registerComponent).toHaveBeenCalledWith(
      componentId,
      expect.any(Function),
      { disabled: false }
    );
    expect(mockVuettyInstance.registerClickHandler).toHaveBeenCalledWith(
      componentId,
      expect.any(Function)
    );
  });

  test('initializes highlight from modelValue and updates selection in single mode', () => {
    const { api, emitted } = createHarness({
      modelValue: 'b'
    });

    expect(api.highlightedIndex.value).toBe(1);
    api.selectHighlighted();

    expect(emitted.some(e => e.event === 'update:modelValue' && e.payload === 'b')).toBe(true);
    expect(emitted.some(e => e.event === 'change' && e.payload === 'b')).toBe(true);
  });

  test('skips disabled items when moving and keeps scroll offset clamped', () => {
    const { api } = createHarness({
      height: 2,
      items: [
        { value: 'a', label: 'Alpha', disabled: false },
        { value: 'b', label: 'Beta', disabled: true },
        { value: 'c', label: 'Charlie', disabled: false },
        { value: 'd', label: 'Delta', disabled: false },
        { value: 'e', label: 'Echo', disabled: true },
        { value: 'f', label: 'Foxtrot', disabled: false }
      ]
    });

    expect(api.highlightedIndex.value).toBe(0);

    api.moveDown();
    expect(api.highlightedIndex.value).toBe(2);
    expect(api.scrollOffset.value).toBe(1);

    api.moveDown();
    expect(api.highlightedIndex.value).toBe(3);
    expect(api.scrollOffset.value).toBe(2);

    api.moveDown();
    expect(api.highlightedIndex.value).toBe(5);
    expect(api.scrollOffset.value).toBe(4);

    api.moveUp();
    expect(api.highlightedIndex.value).toBe(3);
  });

  test('supports multi-selection toggle and selectedIndices', () => {
    const { api, modelValueRef } = createHarness({
      multiple: true,
      modelValue: ['a']
    });

    expect(api.selectedIndices.value).toEqual([0]);

    api.highlightedIndex.value = 1;
    api.selectHighlighted();
    expect(modelValueRef.value).toEqual(['a', 'b']);
    expect(api.selectedIndices.value).toEqual([0, 1]);

    api.highlightedIndex.value = 0;
    api.selectHighlighted();
    expect(modelValueRef.value).toEqual(['b']);
    expect(api.selectedIndices.value).toEqual([1]);
  });

  test('handles key navigation commands and type-to-jump', () => {
    const { api } = createHarness({
      height: 2,
      items: [
        { value: 'a', label: 'Alpha', disabled: false },
        { value: 'b', label: 'Beta', disabled: false },
        { value: 'c', label: 'Charlie', disabled: false },
        { value: 'd', label: 'Delta', disabled: false }
      ]
    });

    api.handleKey({ key: 'end' });
    expect(api.highlightedIndex.value).toBe(3);

    api.handleKey({ key: 'home' });
    expect(api.highlightedIndex.value).toBe(0);

    api.handleKey({ key: 'pagedown' });
    expect(api.highlightedIndex.value).toBe(2);

    api.handleKey({ key: 'pageup' });
    expect(api.highlightedIndex.value).toBe(0);

    api.handleKey({ key: 'char', char: 'd' });
    expect(api.highlightedIndex.value).toBe(3);
  });

  test('updates highlight when modelValue/items change and updates disabled state in input manager', async () => {
    const { api, itemsRef, modelValueRef, disabledRef, componentId } = createHarness({
      modelValue: 'a',
      items: [
        { value: 'a', label: 'Alpha', disabled: false },
        { value: 'b', label: 'Beta', disabled: false },
        { value: 'c', label: 'Charlie', disabled: false }
      ]
    });

    modelValueRef.value = 'c';
    await nextTick();
    expect(api.highlightedIndex.value).toBe(2);

    itemsRef.value = [{ value: 'only', label: 'Only', disabled: false }];
    await nextTick();
    expect(api.highlightedIndex.value).toBe(0);
    expect(api.scrollOffset.value).toBe(0);

    disabledRef.value = true;
    await nextTick();
    expect(mockInputManager.setComponentDisabled).toHaveBeenCalledWith(componentId, true);
  });

  test('emits focus/blur based on input manager focus state and ignores events when disabled', async () => {
    const { api, emitted, disabledRef, componentId } = createHarness();

    focusedId.value = componentId;
    await nextTick();
    expect(emitted.some(e => e.event === 'focus')).toBe(true);

    focusedId.value = null;
    await nextTick();
    expect(emitted.some(e => e.event === 'blur')).toBe(true);

    disabledRef.value = true;
    await nextTick();

    api.handleClick({ type: 'mouse' });
    expect(mockInputManager.focus).not.toHaveBeenCalled();

    const prevIndex = api.highlightedIndex.value;
    api.handleKey({ key: 'down' });
    expect(api.highlightedIndex.value).toBe(prevIndex);
  });

  test('unregisters handlers on unmount', () => {
    const { componentId, unmount } = createHarness();
    expect(mockInputManager.unregisterComponent).not.toHaveBeenCalled();

    unmount();

    expect(mockInputManager.unregisterComponent).toHaveBeenCalledWith(componentId);
    expect(mockVuettyInstance.unregisterClickHandler).toHaveBeenCalledWith(componentId);
  });

  test('jumpToLast on empty list keeps highlight at 0, not -1', () => {
    const { api } = createHarness({ items: [] });

    api.jumpToLast();

    expect(api.highlightedIndex.value).toBe(0);
  });

  test('END key on empty list does not set highlight to -1', () => {
    const { api } = createHarness({ items: [] });

    api.handleKey({ key: 'end' });

    expect(api.highlightedIndex.value).toBeGreaterThanOrEqual(0);
  });

  test('recovers highlight when items arrive after empty list navigation', async () => {
    const { api, itemsRef } = createHarness({ items: [] });

    api.handleKey({ key: 'end' });
    itemsRef.value = [
      { value: 'a', label: 'Alpha', disabled: false },
      { value: 'b', label: 'Beta', disabled: false }
    ];
    await nextTick();

    expect(api.highlightedIndex.value).toBe(0);
  });

  test('clamps negative highlighted index when items change', async () => {
    const { api, itemsRef } = createHarness({ items: [] });

    // Force invalid state (-1) as if it came from a previous empty jump
    api.highlightedIndex.value = -1;
    itemsRef.value = [
      { value: 'a', label: 'Alpha', disabled: false },
      { value: 'b', label: 'Beta', disabled: false }
    ];
    await nextTick();

    // Highlight must recover to a valid index (not stay at -1)
    expect(api.highlightedIndex.value).toBeGreaterThanOrEqual(0);
    expect(api.highlightedIndex.value).toBeLessThan(2);
  });

  test('type-to-jump tolerates items without label', () => {
    const { api } = createHarness({
      items: [{ value: 'a' }, { value: 'beta' }, {}, { value: 'c', label: 'Charlie' }]
    });

    api.handleKey({ key: 'char', char: 'c' });
    expect(api.highlightedIndex.value).toBe(3);

    api.handleKey({ key: 'char', char: 'b' });
    expect(api.highlightedIndex.value).toBe(1);
  });

  test('horizontal lists use left/right and ignore the vertical keys', () => {
    const { api } = createHarness({ config: { horizontal: computed(() => true) } });

    api.handleKey({ key: 'right' });
    expect(api.highlightedIndex.value).toBe(1);

    api.handleKey({ key: 'down' });
    api.handleKey({ key: 'pagedown' });
    expect(api.highlightedIndex.value).toBe(1);

    api.handleKey({ key: 'left' });
    expect(api.highlightedIndex.value).toBe(0);
  });

  test('highlightSelected controls when the highlight moves to the selection', async () => {
    const highlights = [];
    for (const highlightSelected of ['follow', 'initial', 'never']) {
      const { api, modelValueRef } = createHarness({ modelValue: 'b', config: { highlightSelected } });
      const initial = api.highlightedIndex.value;
      modelValueRef.value = 'c';
      await nextTick();
      highlights.push([initial, api.highlightedIndex.value]);
    }

    expect(highlights).toEqual([[1, 2], [1, 1], [0, 0]]);
  });

  test('handleKey reports whether the key was consumed', () => {
    const { api } = createHarness();

    expect(api.handleKey({ key: 'down' })).toBe(true);
    expect(api.handleKey({ key: 'escape' })).toBe(false);
    expect(api.handleKey({ key: 'char', char: 'a' })).toBe(true);
    // No item starts with it: left to the global shortcuts
    expect(api.handleKey({ key: 'char', char: 'q' })).toBe(false);
  });

  test('typing in an empty list does nothing', () => {
    const { api } = createHarness({ items: [] });

    expect(api.handleKey({ key: 'char', char: 'a' })).toBe(false);
    expect(api.highlightedIndex.value).toBe(0);
  });

  test('typeToJump can be disabled, onSelect and onClick are notified', () => {
    const onSelect = mock(() => {});
    const onClick = mock(() => {});
    const { api, itemsRef } = createHarness({ config: { typeToJump: false, onSelect, onClick } });

    api.handleKey({ key: 'char', char: 'g' });
    expect(api.highlightedIndex.value).toBe(0);

    api.handleKey({ key: 'enter' });
    expect(onSelect).toHaveBeenCalledWith(itemsRef.value[0], 0);

    api.handleClick({ action: 'left_click' });
    expect(onClick).toHaveBeenCalledWith({ action: 'left_click' });
  });

  test('jumping to the first item shows the disabled items above it', () => {
    const { api } = createHarness({
      height: 2,
      items: ['a', 'b', 'c', 'd'].map((value, i) => ({ value, label: value, disabled: i === 0 }))
    });

    api.jumpToLast();
    expect(api.scrollOffset.value).toBe(2);

    api.jumpToFirst();
    expect(api.highlightedIndex.value).toBe(1);
    expect(api.scrollOffset.value).toBe(0);
  });
});
