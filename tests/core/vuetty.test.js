/**
 * Essential tests for Vuetty
 * Tests core functionality with minimal mocking
 *
 * Note: This file uses isolated mocks to avoid conflicts with other tests
 */

import { test, expect, describe, beforeEach, afterEach, jest, mock } from 'bun:test';
import { Vuetty } from '../../src/core/vuetty.js';

// Store original process.stdout
const originalStdout = process.stdout;
const originalProcessOn = process.on;
const originalProcessRemoveListener = process.removeListener;

// Mock process.stdout to avoid actual terminal writes
const mockStdout = {
  rows: 24,
  columns: 80,
  write: mock(() => true),
  on: mock(() => {}),
  removeListener: mock(() => {})
};

describe('Vuetty - Constructor and Initialization', () => {
  let vuetty;

  beforeEach(() => {
    // Replace process.stdout with mock
    Object.defineProperty(process, 'stdout', { value: mockStdout, writable: true });
  });

  afterEach(() => {
    if (vuetty) {
      // Don't call unmount as it interacts with real process
      vuetty = null;
    }
    // Restore original stdout
    Object.defineProperty(process, 'stdout', { value: originalStdout, writable: true });
  });

  test('initializes root container', () => {
    vuetty = new Vuetty();

    expect(vuetty.rootContainer).toBeDefined();
    expect(vuetty.rootContainer.type).toBe('root');
  });

  test('initializes viewport state', () => {
    vuetty = new Vuetty();

    expect(vuetty.viewportState).toBeDefined();
    expect(vuetty.viewportState.version).toBe(0);
    expect(vuetty.viewportState.width).toBe(0);
    expect(vuetty.viewportState.height).toBe(0);
  });

  test('initializes viewport configuration', () => {
    vuetty = new Vuetty();

    expect(vuetty.viewport.scrollOffset).toBe(0);
    expect(vuetty.viewport.contentHeight).toBe(0);
    expect(vuetty.viewport.autoScrollToBottom).toBe(true);
    expect(vuetty.viewport.mouseWheelEnabled).toBe(true);
    expect(vuetty.viewport.mouseWheelScrollLines).toBe(3);
  });

  test('accepts custom viewport options', () => {
    vuetty = new Vuetty({
      viewport: {
        autoScrollToBottom: false,
        mouseWheelEnabled: false,
        mouseWheelScrollLines: 5
      }
    });

    expect(vuetty.viewport.autoScrollToBottom).toBe(false);
    expect(vuetty.viewport.mouseWheelEnabled).toBe(false);
    expect(vuetty.viewport.mouseWheelScrollLines).toBe(5);
  });

  test('initializes InputManager', () => {
    vuetty = new Vuetty();

    expect(vuetty.inputManager).toBeDefined();
  });

  test('initializes ClickMap', () => {
    vuetty = new Vuetty();

    expect(vuetty.clickMap).toBeDefined();
    expect(vuetty.clickRouter.handlers).toBeInstanceOf(Map);
  });

  test('initializes with null app and renderer', () => {
    vuetty = new Vuetty();

    expect(vuetty.app).toBeNull();
    expect(vuetty.renderer).toBeNull();
  });
});

describe('Vuetty - Viewport Calculations', () => {
  let vuetty;

  beforeEach(() => {
    Object.defineProperty(process, 'stdout', { value: mockStdout, writable: true });
    vuetty = new Vuetty();
    vuetty.viewport.terminalHeight = 24;
    vuetty.viewport.terminalWidth = 80;
  });

  afterEach(() => {
    vuetty = null;
    Object.defineProperty(process, 'stdout', { value: originalStdout, writable: true });
  });

  test('maxScrollOffset starts at zero before first render', () => {
    expect(vuetty.viewport.maxScrollOffset).toBe(0);
  });

  test('scrollDown before first render is a no-op and does not corrupt scroll offset', () => {
    expect(() => vuetty.scrollDown(5)).not.toThrow();
    expect(Number.isNaN(vuetty.viewport.scrollOffset)).toBe(false);
    expect(vuetty.viewport.scrollOffset).toBe(0);
  });

  test('updateMaxScrollOffset calculates correct max offset', () => {
    vuetty.viewport.contentHeight = 100;
    vuetty.viewport.terminalHeight = 24;

    vuetty.viewportController.updateMaxScrollOffset();

    expect(vuetty.viewport.maxScrollOffset).toBe(76); // 100 - 24
  });

  test('updateMaxScrollOffset handles content smaller than terminal', () => {
    vuetty.viewport.contentHeight = 10;
    vuetty.viewport.terminalHeight = 24;

    vuetty.viewportController.updateMaxScrollOffset();

    expect(vuetty.viewport.maxScrollOffset).toBe(0);
  });

  test('clampScrollOffset clamps to zero', () => {
    vuetty.viewport.scrollOffset = -10;
    vuetty.viewport.maxScrollOffset = 50;

    vuetty.viewportController.clampScrollOffset();

    expect(vuetty.viewport.scrollOffset).toBe(0);
  });

  test('clampScrollOffset clamps to max', () => {
    vuetty.viewport.scrollOffset = 100;
    vuetty.viewport.maxScrollOffset = 50;

    vuetty.viewportController.clampScrollOffset();

    expect(vuetty.viewport.scrollOffset).toBe(50);
  });

  test('clampScrollOffset leaves valid offset unchanged', () => {
    vuetty.viewport.scrollOffset = 25;
    vuetty.viewport.maxScrollOffset = 50;

    vuetty.viewportController.clampScrollOffset();

    expect(vuetty.viewport.scrollOffset).toBe(25);
  });

  test('isAtBottom returns true when at bottom', () => {
    vuetty.viewport.scrollOffset = 50;
    vuetty.viewport.maxScrollOffset = 50;

    expect(vuetty.viewportController.isAtBottom()).toBe(true);
  });

  test('isAtBottom returns false when not at bottom', () => {
    vuetty.viewport.scrollOffset = 25;
    vuetty.viewport.maxScrollOffset = 50;

    expect(vuetty.viewportController.isAtBottom()).toBe(false);
  });

  test('shouldShowScrollIndicator returns true when content exceeds viewport', () => {
    vuetty.viewport.terminalHeight = 24;
    vuetty.viewport.contentHeight = 100;
    vuetty.viewport.scrollIndicatorMode = 'reserved';

    expect(vuetty.viewportController.shouldShowScrollIndicator()).toBe(true);
  });

  test('shouldShowScrollIndicator returns false when content fits', () => {
    vuetty.viewport.terminalHeight = 24;
    vuetty.viewport.contentHeight = 20;
    vuetty.viewport.scrollIndicatorMode = 'reserved';

    expect(vuetty.viewportController.shouldShowScrollIndicator()).toBe(false);
  });
});

describe('Vuetty - Cleanup Handlers', () => {
  let vuetty;

  const SIGNALS = ['exit', 'SIGTERM', 'SIGHUP', 'uncaughtException', 'unhandledRejection'];

  const listenerCounts = () =>
    Object.fromEntries(SIGNALS.map((signal) => [signal, process.listeners(signal).length]));

  beforeEach(() => {
    Object.defineProperty(process, 'stdout', { value: mockStdout, writable: true });
    vuetty = new Vuetty();
  });

  afterEach(() => {
    Object.defineProperty(process, 'stdout', { value: originalStdout, writable: true });
    vuetty = null;
  });

  test('watchSignals registers one listener per signal', () => {
    const before = listenerCounts();

    vuetty.terminal.watchSignals();

    const after = listenerCounts();
    for (const signal of SIGNALS) {
      expect(after[signal]).toBe(before[signal] + 1);
    }
  });

  test('unmount removes all handlers registered by watchSignals', () => {
    const before = listenerCounts();

    vuetty.terminal.watchSignals();
    vuetty.unmount();

    const after = listenerCounts();
    for (const signal of SIGNALS) {
      expect(after[signal]).toBe(before[signal]);
    }
  });

  test('repeated mount/unmount cycles do not accumulate signal listeners', () => {
    const before = listenerCounts();

    for (let i = 0; i < 3; i++) {
      vuetty.terminal.watchSignals();
      vuetty.unmount();
    }

    const after = listenerCounts();
    for (const signal of SIGNALS) {
      expect(after[signal]).toBe(before[signal]);
    }
  });
});

describe('Vuetty - Scrolling', () => {
  let vuetty;

  beforeEach(() => {
    Object.defineProperty(process, 'stdout', { value: mockStdout, writable: true });
    vuetty = new Vuetty();
    vuetty.viewport.terminalHeight = 24;
    vuetty.viewport.contentHeight = 100;
    vuetty.viewport.scrollOffset = 0;
    vuetty.viewportController.updateMaxScrollOffset();

    // Mock render methods
    vuetty.render = mock(() => {});
    vuetty.renderScroll = mock(() => {});
  });

  afterEach(() => {
    vuetty.viewportController.cancelPendingScroll();
    vuetty = null;
    Object.defineProperty(process, 'stdout', { value: originalStdout, writable: true });
  });

  test('scrollUp decreases scroll offset', () => {
    vuetty.viewport.scrollOffset = 10;

    vuetty.scrollUp(5);

    expect(vuetty.viewport.scrollOffset).toBe(5);
  });

  test('scrollUp clamps at zero', () => {
    vuetty.viewport.scrollOffset = 3;

    vuetty.scrollUp(5);

    expect(vuetty.viewport.scrollOffset).toBe(0);
  });

  test('scrollUp does nothing when already at top', () => {
    vuetty.viewport.scrollOffset = 0;
    const initialOffset = vuetty.viewport.scrollOffset;

    vuetty.scrollUp(5);

    expect(vuetty.viewport.scrollOffset).toBe(initialOffset);
  });

  test('scrollDown increases scroll offset', () => {
    vuetty.viewport.scrollOffset = 10;

    vuetty.scrollDown(5);

    expect(vuetty.viewport.scrollOffset).toBe(15);
  });

  test('scrollDown clamps at max', () => {
    vuetty.viewport.scrollOffset = 74; // max is 76 (100 - 24)

    vuetty.scrollDown(5);

    expect(vuetty.viewport.scrollOffset).toBe(76);
  });

  test('scrollDown does nothing when already at bottom', () => {
    vuetty.viewport.scrollOffset = 76; // max
    const initialOffset = vuetty.viewport.scrollOffset;

    vuetty.scrollDown(5);

    expect(vuetty.viewport.scrollOffset).toBe(initialOffset);
  });

  test('scrollToTop sets offset to zero', () => {
    vuetty.viewport.scrollOffset = 50;

    vuetty.scrollToTop();

    expect(vuetty.viewport.scrollOffset).toBe(0);
    expect(vuetty.render).toHaveBeenCalled();
  });

  test('scrollToBottom sets offset to max', () => {
    vuetty.viewport.scrollOffset = 10;

    vuetty.scrollToBottom();

    expect(vuetty.viewport.scrollOffset).toBe(76); // 100 - 24
    expect(vuetty.render).toHaveBeenCalled();
  });

  test('pageUp scrolls by terminal height', () => {
    vuetty.viewport.scrollOffset = 50;
    vuetty.scrollUp = mock(() => {});

    vuetty.pageUp();

    expect(vuetty.scrollUp).toHaveBeenCalledWith(24);
  });

  test('pageDown scrolls by terminal height', () => {
    vuetty.viewport.scrollOffset = 10;
    vuetty.scrollDown = mock(() => {});

    vuetty.pageDown();

    expect(vuetty.scrollDown).toHaveBeenCalledWith(24);
  });
});

describe('Vuetty - Click Handlers', () => {
  let vuetty;

  beforeEach(() => {
    Object.defineProperty(process, 'stdout', { value: mockStdout, writable: true });
    vuetty = new Vuetty();
  });

  afterEach(() => {
    vuetty = null;
    Object.defineProperty(process, 'stdout', { value: originalStdout, writable: true });
  });

  test('registerClickHandler adds handler', () => {
    const handler = mock(() => {});

    vuetty.registerClickHandler('btn1', handler);

    expect(vuetty.clickRouter.handlers.has('btn1')).toBe(true);
    expect(vuetty.clickRouter.handlers.get('btn1')).toBe(handler);
  });

  test('unregisterClickHandler removes handler', () => {
    const handler = mock(() => {});
    vuetty.registerClickHandler('btn1', handler);

    vuetty.unregisterClickHandler('btn1');

    expect(vuetty.clickRouter.handlers.has('btn1')).toBe(false);
  });

  test('multiple handlers can be registered', () => {
    const handler1 = mock(() => {});
    const handler2 = mock(() => {});

    vuetty.registerClickHandler('btn1', handler1);
    vuetty.registerClickHandler('btn2', handler2);

    expect(vuetty.clickRouter.handlers.size).toBe(2);
    expect(vuetty.clickRouter.handlers.get('btn1')).toBe(handler1);
    expect(vuetty.clickRouter.handlers.get('btn2')).toBe(handler2);
  });

  test('dispatch sends wheel events to the component under the pointer', () => {
    const handler = mock(() => true);
    vuetty.clickRouter.clickMap = {
      isDirty: false,
      hitTestAll: mock(() => ['virtual-list'])
    };
    vuetty.inputManager.onInputChange = mock(() => {});
    vuetty.registerClickHandler('virtual-list', handler);

    const event = { action: 'wheel_down', x: 4, y: 2 };

    expect(vuetty.clickRouter.dispatch(event)).toBe(true);
    expect(handler).toHaveBeenCalledWith(event);
    expect(vuetty.inputManager.onInputChange).toHaveBeenCalled();
  });

  test('viewport wheel falls back only when no component handles the event', () => {
    vuetty.viewport.mouseWheelEnabled = true;
    vuetty.viewport.mouseWheelScrollLines = 3;
    vuetty.scrollDown = mock(() => {});
    vuetty.inputManager.onInputChange = mock(() => {});
    vuetty.clickRouter.clickMap = {
      isDirty: false,
      hitTestAll: mock(() => ['virtual-list'])
    };
    vuetty.registerClickHandler('virtual-list', mock(() => true));

    expect(vuetty.inputDispatcher.handleMouse({ action: 'wheel_down', x: 4, y: 2 })).toBe(true);
    expect(vuetty.scrollDown).not.toHaveBeenCalled();
    expect(vuetty.inputManager.onInputChange).toHaveBeenCalled();

    vuetty.clickMap.hitTestAll = mock(() => []);

    expect(vuetty.inputDispatcher.handleMouse({ action: 'wheel_down', x: 40, y: 20 })).toBe(true);
    expect(vuetty.scrollDown).toHaveBeenCalledWith(3);
  });
});

describe('Vuetty - Mouse Tracking', () => {
  let vuetty;
  let writeCallCount;

  beforeEach(() => {
    writeCallCount = 0;
    const mockWrite = mock(() => {
      writeCallCount++;
      return true;
    });
    Object.defineProperty(process, 'stdout', {
      value: { ...mockStdout, write: mockWrite },
      writable: true
    });
    vuetty = new Vuetty();
    vuetty.render = mock(() => {});
  });

  afterEach(() => {
    vuetty = null;
    Object.defineProperty(process, 'stdout', { value: originalStdout, writable: true });
  });

  test('enableMouseTracking sets flag and writes escape sequences', () => {
    vuetty.viewport.mouseTrackingEnabled = false;

    vuetty.enableMouseTracking();

    expect(vuetty.viewport.mouseTrackingEnabled).toBe(true);
    expect(writeCallCount).toBe(1);
  });

  test('enableMouseTracking does nothing if already enabled', () => {
    vuetty.viewport.mouseTrackingEnabled = true;
    writeCallCount = 0;

    vuetty.enableMouseTracking();

    expect(writeCallCount).toBe(0);
  });

  test('disableMouseTracking clears flag and writes escape sequences', () => {
    vuetty.viewport.mouseTrackingEnabled = true;

    vuetty.disableMouseTracking();

    expect(vuetty.viewport.mouseTrackingEnabled).toBe(false);
    expect(writeCallCount).toBe(1);
  });

  test('disableMouseTracking does nothing if already disabled', () => {
    vuetty.viewport.mouseTrackingEnabled = false;
    writeCallCount = 0;

    vuetty.disableMouseTracking();

    expect(writeCallCount).toBe(0);
  });

  test('toggleMouseTracking enables when disabled', () => {
    vuetty.viewport.mouseTrackingEnabled = false;

    vuetty.toggleMouseTracking();

    expect(vuetty.viewport.mouseTrackingEnabled).toBe(true);
  });

  test('toggleMouseTracking disables when enabled', () => {
    vuetty.viewport.mouseTrackingEnabled = true;

    vuetty.toggleMouseTracking();

    expect(vuetty.viewport.mouseTrackingEnabled).toBe(false);
  });
});

describe('Vuetty - Output Management', () => {
  let vuetty;

  beforeEach(() => {
    Object.defineProperty(process, 'stdout', { value: mockStdout, writable: true });
    vuetty = new Vuetty();
  });

  afterEach(() => {
    vuetty = null;
    Object.defineProperty(process, 'stdout', { value: originalStdout, writable: true });
  });

  test('handleUpdate stores output', () => {
    vuetty.render = mock(() => {});
    const output = 'Line 1\nLine 2\nLine 3';

    vuetty.handleUpdate(output);

    expect(vuetty.getOutput()).toBe(output);
  });

  test('handleUpdate invalidates visible lines cache', () => {
    vuetty.render = mock(() => {});
    vuetty.viewportController.visibleLinesCache.output = 'old';

    vuetty.handleUpdate('new output');

    expect(vuetty.viewportController.visibleLinesCache.output).toBeNull();
  });

  test('handleUpdate calls render', () => {
    vuetty.render = mock(() => {});

    vuetty.handleUpdate('output');

    expect(vuetty.render).toHaveBeenCalled();
  });

  test('getOutput returns current output', () => {
    vuetty.viewportController.setOutput('Test output');

    expect(vuetty.getOutput()).toBe('Test output');
  });
});

describe('Vuetty - Scroll Indicator', () => {
  let vuetty;

  beforeEach(() => {
    Object.defineProperty(process, 'stdout', { value: mockStdout, writable: true });
    vuetty = new Vuetty();
    vuetty.viewport.terminalHeight = 24;
    vuetty.viewport.contentHeight = 100;
    vuetty.viewport.mouseTrackingEnabled = true;
  });

  afterEach(() => {
    vuetty = null;
    Object.defineProperty(process, 'stdout', { value: originalStdout, writable: true });
  });

  test('getScrollIndicator shows top position', () => {
    vuetty.viewport.scrollOffset = 0;
    vuetty.viewportController.updateMaxScrollOffset();

    const indicator = vuetty.viewportController.getScrollIndicator();

    expect(indicator).toContain('[Top]');
    expect(indicator).toContain('1-24 of 100');
  });

  test('getScrollIndicator shows bottom position', () => {
    vuetty.viewport.scrollOffset = 76; // 100 - 24
    vuetty.viewportController.updateMaxScrollOffset();

    const indicator = vuetty.viewportController.getScrollIndicator();

    expect(indicator).toContain('[Bottom]');
    expect(indicator).toContain('77-100 of 100');
  });

  test('getScrollIndicator shows middle position with percentage', () => {
    vuetty.viewport.scrollOffset = 38; // ~50%
    vuetty.viewportController.updateMaxScrollOffset();

    const indicator = vuetty.viewportController.getScrollIndicator();

    expect(indicator).toContain('%');
    expect(indicator).toContain('39-62 of 100');
  });

  test('getScrollIndicator shows scroll mode indicator', () => {
    vuetty.viewport.mouseTrackingEnabled = true;

    const indicator = vuetty.viewportController.getScrollIndicator();

    expect(indicator).toContain('[Scroll]');
    expect(indicator).toContain('(Alt+M)');
  });

  test('getScrollIndicator shows select mode indicator', () => {
    vuetty.viewport.mouseTrackingEnabled = false;

    const indicator = vuetty.viewportController.getScrollIndicator();

    expect(indicator).toContain('[Select]');
    expect(indicator).toContain('(Alt+M)');
  });

  test('getScrollIndicator handles content equals viewport', () => {
    vuetty.viewport.contentHeight = 24;
    vuetty.viewport.scrollOffset = 0;
    vuetty.viewportController.updateMaxScrollOffset();

    const indicator = vuetty.viewportController.getScrollIndicator();

    expect(indicator).toContain('1-24 of 24');
    expect(indicator).not.toContain('[Top]');
    expect(indicator).not.toContain('[Bottom]');
  });
});

describe('Vuetty - Resize Handling', () => {
  let vuetty;

  beforeEach(() => {
    Object.defineProperty(process, 'stdout', { value: mockStdout, writable: true });
    vuetty = new Vuetty();
    vuetty.logUpdate = { clear: mock(() => {}) };
    vuetty.layoutEngine = { invalidateLayout: mock(() => {}) };
    vuetty.clickRouter.clickMap = { invalidate: mock(() => {}) };
    vuetty.renderer = { forceUpdate: mock(() => {}) };
  });

  afterEach(() => {
    vuetty.terminal.cancelPendingResize();
    vuetty = null;
    Object.defineProperty(process, 'stdout', { value: originalStdout, writable: true });
  });

  test('handleResize debounces multiple calls', () => {
    jest.useFakeTimers();
    try {
      vuetty.performResize = mock(() => {});

      vuetty.terminal.handleResize();
      vuetty.terminal.handleResize();
      vuetty.terminal.handleResize();

      // Debounce is 100ms during rapid resize
      jest.advanceTimersByTime(99);
      expect(vuetty.performResize).not.toHaveBeenCalled();

      jest.advanceTimersByTime(1);
      expect(vuetty.performResize).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(500);
      expect(vuetty.performResize).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  test('performResize updates viewport dimensions', () => {
    process.stdout.rows = 30;
    process.stdout.columns = 100;
    vuetty.viewport.scrollIndicatorMode = 'reserved';

    vuetty.performResize();

    expect(vuetty.viewport.terminalHeight).toBe(29); // 30 - 1 for indicator
    expect(vuetty.viewport.terminalWidth).toBe(100);
  });

  test('performResize updates reactive viewport state', () => {
    process.stdout.rows = 30;
    process.stdout.columns = 100;
    const initialVersion = vuetty.viewportState.version;

    vuetty.performResize();

    expect(vuetty.viewportState.version).toBe(initialVersion + 1);
    expect(vuetty.viewportState.width).toBe(100);
    expect(vuetty.viewportState.height).toBe(29);
  });

  test('performResize clears logUpdate', () => {
    vuetty.performResize();

    expect(vuetty.logUpdate.clear).toHaveBeenCalled();
  });

  test('performResize invalidates layout engine', () => {
    vuetty.performResize();

    expect(vuetty.layoutEngine.invalidateLayout).toHaveBeenCalledWith(vuetty.rootContainer);
  });

  test('performResize invalidates click map', () => {
    vuetty.performResize();

    expect(vuetty.clickMap.invalidate).toHaveBeenCalled();
  });

  test('performResize forces renderer update', () => {
    vuetty.performResize();

    expect(vuetty.renderer.forceUpdate).toHaveBeenCalled();
  });
});

describe('Vuetty - Terminal Write Batching', () => {
  let vuetty;

  afterEach(() => {
    vuetty = null;
    Object.defineProperty(process, 'stdout', { value: originalStdout, writable: true });
    process.on = originalProcessOn;
    process.removeListener = originalProcessRemoveListener;
  });

  test('watchSignals cleanup writes terminal restore codes in one write', () => {
    const write = mock(() => true);
    Object.defineProperty(process, 'stdout', {
      value: { ...mockStdout, write },
      writable: true
    });

    process.on = mock(() => process);
    vuetty = new Vuetty();

    vuetty.terminal.watchSignals();
    vuetty.terminal.restore();

    expect(process.stdout.write).toHaveBeenCalledTimes(1);
    expect(process.stdout.write.mock.calls[0][0]).toContain('\x1b[?25h\x1b[?1049l');
  });

  test('unmount writes final terminal restore sequence in one synchronized write', () => {
    const write = mock(() => true);
    Object.defineProperty(process, 'stdout', {
      value: { ...mockStdout, write },
      writable: true
    });

    vuetty = new Vuetty();
    vuetty.inputManager.disable = mock(() => {});
    vuetty.inputManager.clear = mock(() => {});
    vuetty.logUpdate = { done: mock(() => {}), clear: mock(() => {}) };
    vuetty.layoutEngine = { clearCache: mock(() => {}) };
    vuetty.clickRouter.clickMap = { clear: mock(() => {}) };
    vuetty.viewport.mouseTrackingEnabled = true;

    vuetty.unmount();

    expect(process.stdout.write).toHaveBeenCalledTimes(1);
    const finalWrite = process.stdout.write.mock.calls[0][0];
    expect(finalWrite).toContain('\x1b[?2026h');
    expect(finalWrite).toContain('\x1b[?1006l\x1b[?1000l');
    expect(finalWrite).toContain('\x1b[?1049l');
    expect(finalWrite).toContain('\x1b[?25h');
    expect(finalWrite).toContain('\x1b[?2026l');
  });
});

describe('Vuetty - External App Handoff', () => {
  let vuetty;
  let processOnMock;
  let processRemoveListenerMock;

  beforeEach(() => {
    const write = mock(() => true);
    Object.defineProperty(process, 'stdout', {
      value: { ...mockStdout, write },
      writable: true
    });

    processOnMock = mock(() => process);
    processRemoveListenerMock = mock(() => process);
    process.on = processOnMock;
    process.removeListener = processRemoveListenerMock;

    vuetty = new Vuetty();
    vuetty.logUpdate = { clear: mock(() => {}) };
    vuetty.renderer = { forceUpdate: mock(() => {}) };
    vuetty.terminal.watchResize();

    vuetty.inputManager.enabled = true;
    vuetty.inputManager.disable = mock(() => {
      vuetty.inputManager.enabled = false;
    });
    vuetty.inputManager.enable = mock(() => {
      vuetty.inputManager.enabled = true;
    });

    vuetty.terminal.externalProcessRunner = mock(() => ({ status: 0 }));
  });

  afterEach(() => {
    vuetty = null;
    Object.defineProperty(process, 'stdout', { value: originalStdout, writable: true });
    process.on = originalProcessOn;
    process.removeListener = originalProcessRemoveListener;
  });

  test('runExternalApp hands off terminal control and restores TUI', () => {
    const result = vuetty.runExternalApp('vi', ['test.txt']);

    expect(result.status).toBe(0);
    expect(vuetty.terminal.externalProcessRunner).toHaveBeenCalledWith(
      'vi',
      ['test.txt'],
      expect.objectContaining({ stdio: 'inherit' })
    );
    expect(vuetty.inputManager.disable).toHaveBeenCalledTimes(1);
    expect(vuetty.inputManager.enable).toHaveBeenCalledTimes(1);
    expect(vuetty.logUpdate.clear).toHaveBeenCalledTimes(1);
    expect(vuetty.renderer.forceUpdate).toHaveBeenCalledTimes(1);
    expect(processRemoveListenerMock).toHaveBeenCalledWith('SIGWINCH', vuetty.terminal.handleResize);
    expect(processOnMock).toHaveBeenCalledWith('SIGWINCH', vuetty.terminal.handleResize);

    const writes = process.stdout.write.mock.calls.map(([chunk]) => chunk).join('');
    expect(writes).toContain('\x1b[?2026h'); // sync start
    expect(writes).toContain('\x1b[?2026l'); // sync end
    expect(writes).toContain('\x1b[2J\x1b[H'); // clear + home
    expect(writes).not.toContain('\x1b[?1049l'); // preserve alt buffer by default
    expect(writes).not.toContain('\x1b[?1049h');
    expect(writes).toContain('\x1b[?25h');   // show cursor
    expect(writes).toContain('\x1b[?25l');   // hide cursor
  });

  test('runExternalApp restores terminal state even when command fails', () => {
    vuetty.terminal.externalProcessRunner = mock(() => {
      throw new Error('spawn failed');
    });

    expect(() => vuetty.runExternalApp('vi')).toThrow('spawn failed');
    expect(vuetty.inputManager.enable).toHaveBeenCalledTimes(1);
    expect(vuetty.logUpdate.clear).toHaveBeenCalledTimes(1);
    expect(vuetty.renderer.forceUpdate).toHaveBeenCalledTimes(1);

    const writes = process.stdout.write.mock.calls.map(([chunk]) => chunk).join('');
    expect(writes).toContain('\x1b[2J\x1b[H'); // restore view with clear/home
  });

  test('runExternalApp accepts options as second argument', () => {
    vuetty.runExternalApp('vi', { cwd: '/tmp' });

    expect(vuetty.terminal.externalProcessRunner).toHaveBeenCalledWith(
      'vi',
      [],
      expect.objectContaining({
        cwd: '/tmp',
        stdio: 'inherit'
      })
    );
  });

  test('runExternalApp exits and re-enters alternate buffer when preserveAlternateBuffer is false', () => {
    vuetty.runExternalApp('vi', ['test.txt'], { preserveAlternateBuffer: false });

    const writes = process.stdout.write.mock.calls.map(([chunk]) => chunk).join('');
    expect(writes).toContain('\x1b[?1049l');
    expect(writes).toContain('\x1b[?1049h');
  });

  test('runExternalApp throws when called before mount', () => {
    vuetty.logUpdate = null;

    expect(() => vuetty.runExternalApp('vi')).toThrow('requires a mounted Vuetty instance');
    expect(vuetty.terminal.externalProcessRunner).not.toHaveBeenCalled();
  });
});
