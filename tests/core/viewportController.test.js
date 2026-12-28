import { afterEach, beforeEach, describe, expect, jest, mock, test } from 'bun:test';
import { ViewportController } from '../../src/core/viewportController.js';
import { stripAnsi } from '../helpers/test-utils.js';

const numbered = (count) => Array.from({ length: count }, (_, i) => `line ${i}`).join('\n');

describe('ViewportController', () => {
  let controller;
  let hooks;

  beforeEach(() => {
    hooks = {
      getBackgroundCode: () => null,
      onScroll: mock(() => {}),
      renderScroll: mock(() => {}),
      repaint: mock(() => {})
    };
    controller = new ViewportController({}, hooks);
    controller.viewport.terminalHeight = 10;
    controller.viewport.terminalWidth = 40;
  });

  afterEach(() => controller.cancelPendingScroll());

  test('displays the visible lines, then the scroll indicator', () => {
    controller.setOutput(numbered(30));
    controller.syncWithOutput();
    controller.moveTo(5);

    const lines = stripAnsi(controller.composeVisibleOutput()).split('\n');

    expect(lines).toHaveLength(11);
    expect(lines[0]).toBe('line 5');
    expect(lines[10]).toContain('Lines 6-15 of 30');
  });

  test('follows growing content only from the bottom', () => {
    controller.setOutput(numbered(20));
    controller.syncWithOutput();
    controller.moveTo(10);
    controller.setOutput(numbered(25));
    controller.syncWithOutput();
    expect(controller.viewport.scrollOffset).toBe(15);

    controller.moveTo(3);
    controller.setOutput(numbered(40));
    controller.syncWithOutput();
    expect(controller.viewport.scrollOffset).toBe(3);
  });

  describe('rapid scrolling', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      controller.setOutput(numbered(100));
      controller.syncWithOutput();
    });
    afterEach(() => jest.useRealTimers());

    test('is coalesced into one render', () => {
      controller.scrollBy(1);
      controller.scrollBy(1);
      controller.scrollBy(1);
      expect(hooks.renderScroll).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(50);

      expect(hooks.renderScroll).toHaveBeenCalledTimes(2);
      expect(hooks.repaint).not.toHaveBeenCalled();
      expect(controller.viewport.scrollOffset).toBe(3);
    });

    test('repaints everything after a large move', () => {
      controller.scrollBy(1);
      controller.scrollBy(4);
      controller.scrollBy(4);
      jest.advanceTimersByTime(50);

      expect(hooks.repaint).toHaveBeenCalledTimes(1);
    });

    test('scrolling past the end renders nothing', () => {
      controller.scrollBy(-5);

      expect(hooks.onScroll).not.toHaveBeenCalled();
      expect(hooks.renderScroll).not.toHaveBeenCalled();
    });
  });
});
