import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import { InputManager, MAX_PASTE_LENGTH, ESCAPE_TIMEOUT } from '../../src/core/inputManager.js';

const STDIN_KEYS = [
  'isTTY',
  'setRawMode',
  'resume',
  'pause',
  'setEncoding',
  'on',
  'removeListener'
];

function setStdinProp(key, value) {
  try {
    Object.defineProperty(process.stdin, key, {
      value,
      configurable: true,
      writable: true
    });
  } catch {
    process.stdin[key] = value;
  }
}

const escapeDelay = () => new Promise(resolve => setTimeout(resolve, ESCAPE_TIMEOUT + 15));

describe('InputManager integration behavior', () => {
  const originalDescriptors = {};

  beforeEach(() => {
    for (const key of STDIN_KEYS) {
      originalDescriptors[key] = Object.getOwnPropertyDescriptor(process.stdin, key);
    }
  });

  afterEach(() => {
    for (const key of STDIN_KEYS) {
      const descriptor = originalDescriptors[key];
      try {
        if (descriptor) {
          Object.defineProperty(process.stdin, key, descriptor);
        } else {
          delete process.stdin[key];
        }
      } catch {
        // Best-effort restore for environments with restricted descriptors
      }
    }
  });

  test('enable/disable configures stdin raw mode lifecycle when TTY', () => {
    const setRawMode = mock(() => {});
    const resume = mock(() => {});
    const pause = mock(() => {});
    const setEncoding = mock(() => {});
    const on = mock(() => {});
    const removeListener = mock(() => {});

    setStdinProp('isTTY', true);
    setStdinProp('setRawMode', setRawMode);
    setStdinProp('resume', resume);
    setStdinProp('pause', pause);
    setStdinProp('setEncoding', setEncoding);
    setStdinProp('on', on);
    setStdinProp('removeListener', removeListener);

    const manager = new InputManager();
    manager.enable();

    expect(manager.enabled).toBe(true);
    expect(setRawMode).toHaveBeenCalledWith(true);
    expect(resume).toHaveBeenCalledTimes(1);
    expect(setEncoding).toHaveBeenCalledWith('utf8');
    expect(on).toHaveBeenCalledWith('data', manager.handleData);

    manager.disable();

    expect(manager.enabled).toBe(false);
    expect(removeListener).toHaveBeenCalledWith('data', manager.handleData);
    expect(pause).toHaveBeenCalledTimes(1);
    expect(setRawMode).toHaveBeenCalledWith(false);
  });

  test('enable/disable are idempotent and skip raw mode when not TTY', () => {
    const setRawMode = mock(() => {});
    const resume = mock(() => {});
    const pause = mock(() => {});
    const setEncoding = mock(() => {});
    const on = mock(() => {});
    const removeListener = mock(() => {});

    setStdinProp('isTTY', false);
    setStdinProp('setRawMode', setRawMode);
    setStdinProp('resume', resume);
    setStdinProp('pause', pause);
    setStdinProp('setEncoding', setEncoding);
    setStdinProp('on', on);
    setStdinProp('removeListener', removeListener);

    const manager = new InputManager();

    manager.enable();
    manager.enable();

    expect(resume).toHaveBeenCalledTimes(1);
    expect(on).toHaveBeenCalledTimes(1);
    expect(setRawMode).not.toHaveBeenCalled();

    manager.disable();
    manager.disable();
    expect(removeListener).toHaveBeenCalledTimes(1);
    expect(pause).toHaveBeenCalledTimes(1);
  });

  test('handleData tokenizes plain chars and escape pairs', () => {
    const manager = new InputManager();
    manager.handleKeyPress = mock(() => {});

    manager.handleData('ab');
    manager.handleData('\x1bx');

    expect(manager.handleKeyPress.mock.calls.map(c => c[0])).toEqual(['a', 'b', '\x1bx']);
    expect(manager.buffer).toBe('');
  });

  test('handleData buffers incomplete SGR mouse sequences then flushes once complete', () => {
    const manager = new InputManager();
    manager.handleMouseEvent = mock(() => {});
    manager.handleKeyPress = mock(() => {});

    manager.handleData('\x1b[<0;10;');
    expect(manager.handleMouseEvent).not.toHaveBeenCalled();
    expect(manager.buffer).toBe('\x1b[<0;10;');

    manager.handleData('5MZ');

    expect(manager.handleMouseEvent).toHaveBeenCalledWith('\x1b[<0;10;5M');
    expect(manager.handleKeyPress).toHaveBeenCalledWith('Z');
    expect(manager.buffer).toBe('');
  });

  test('handleData routes normal mouse and CSI key sequences', () => {
    const manager = new InputManager();
    manager.handleMouseEvent = mock(() => {});
    manager.handleKeyPress = mock(() => {});

    manager.handleData('\x1b[65;10;11M');
    manager.handleData('\x1b[1;2A');

    expect(manager.handleMouseEvent).toHaveBeenCalledWith('\x1b[65;10;11M');
    expect(manager.handleKeyPress).toHaveBeenCalledWith('\x1b[1;2A');
  });

  test('handleData handles lone and incomplete ESC sequences safely', async () => {
    const manager = new InputManager();
    manager.handleKeyPress = mock(() => {});

    manager.handleData('\x1b');
    expect(manager.handleKeyPress).not.toHaveBeenCalled();
    await escapeDelay();
    expect(manager.handleKeyPress).toHaveBeenCalledWith('\x1b');

    manager.handleKeyPress.mockClear();
    manager.handleData('\x1b[');
    expect(manager.handleKeyPress).not.toHaveBeenCalled();
    expect(manager.buffer).toBe('\x1b[');

    manager.handleData('A');
    expect(manager.handleKeyPress).toHaveBeenCalledWith('\x1b[A');
    expect(manager.buffer).toBe('');
  });

  test('handleKeyPress handles global ctrl+c and alt+m shortcuts', () => {
    const onExit = mock(() => {});
    const toggleMouseTracking = mock(() => {});
    const manager = new InputManager({ onExit });
    manager.setVuettyInstance({ toggleMouseTracking });

    manager.handleKeyPress('\x03');
    manager.handleKeyPress('\x1bm');

    expect(onExit).toHaveBeenCalledTimes(1);
    expect(toggleMouseTracking).toHaveBeenCalledTimes(1);
  });

  test('handleKeyPress handles mouse sequences before key parsing', () => {
    const manager = new InputManager();
    manager.handleMouseEvent = mock(() => {});

    manager.handleKeyPress('\x1b[<0;4;3M');

    expect(manager.handleMouseEvent).toHaveBeenCalledWith('\x1b[<0;4;3M');
  });

  test('handleKeyPress captures debug key events and supports tab navigation', () => {
    const captureEvent = mock(() => {});
    const focusNext = mock(() => true);
    const manager = new InputManager();
    manager.setVuettyInstance({
      debugServer: { captureEvent }
    });
    manager.focusNext = focusNext;

    manager.handleKeyPress('\t');

    expect(focusNext).toHaveBeenCalledTimes(1);
    expect(captureEvent).toHaveBeenCalledTimes(1);
    expect(captureEvent.mock.calls[0][0]).toBe('input.key');
  });

  test('handleKeyPress gives priority to viewport handler when consumed', () => {
    const componentHandler = mock(() => true);
    const viewportHandler = mock(() => true);
    const onInputChange = mock(() => {});
    const manager = new InputManager({ onInputChange });

    manager.registerComponent('comp', componentHandler);
    manager.setViewportHandler(viewportHandler);
    onInputChange.mockClear();
    manager.handleKeyPress('k');

    expect(viewportHandler).toHaveBeenCalledTimes(1);
    expect(componentHandler).not.toHaveBeenCalled();
    expect(onInputChange).not.toHaveBeenCalled();
  });

  test('handleKeyPress dispatches to focused component then non-focusable shortcuts', () => {
    const focusedHandler = mock(() => false);
    const globalShortcutHandler = mock(() => true);
    const onInputChange = mock(() => {});
    const manager = new InputManager({ onInputChange });

    manager.registerComponent('focused', focusedHandler);
    manager.registerComponent('global', globalShortcutHandler, {
      focusable: false
    });
    manager.focus('focused');

    manager.handleKeyPress('a');

    expect(focusedHandler).toHaveBeenCalledTimes(1);
    expect(globalShortcutHandler).toHaveBeenCalledTimes(1);
    expect(onInputChange).toHaveBeenCalled();
  });

  test('focusPrevious clears focus when only disabled or non-focusable components remain', () => {
    const manager = new InputManager();
    manager.registerComponent('a', () => {});
    manager.registerComponent('b', () => {}, { disabled: true });
    manager.registerComponent('c', () => {}, { focusable: false });

    manager.focus('a');
    manager.setComponentDisabled('a', true);
    const result = manager.focusPrevious();

    expect(result).toBe(false);
    expect(manager.focusedId.value).toBe(null);
  });

  test('handleMouseEvent captures debug payload and forwards to viewport handler', () => {
    const captureEvent = mock(() => {});
    const viewportHandler = mock(() => true);
    const manager = new InputManager();
    manager.setVuettyInstance({
      debugServer: { captureEvent }
    });
    manager.setViewportHandler(viewportHandler);

    manager.handleMouseEvent('\x1b[<0;7;9M');

    expect(captureEvent).toHaveBeenCalledTimes(1);
    expect(captureEvent.mock.calls[0][0]).toBe('input.mouse');
    expect(viewportHandler).toHaveBeenCalledTimes(1);
    expect(viewportHandler.mock.calls[0][0]).toMatchObject({
      type: 'mouse',
      action: 'left_click',
      x: 7,
      y: 9
    });
  });

  test('handleMouseEvent ignores invalid sequences', () => {
    const viewportHandler = mock(() => true);
    const manager = new InputManager();
    manager.setViewportHandler(viewportHandler);

    manager.handleMouseEvent('not-a-mouse-seq');

    expect(viewportHandler).not.toHaveBeenCalled();
  });

  test('bracketed paste: single data event assembles one paste', () => {
    const pasteHandler = mock(() => {});
    const manager = new InputManager();
    manager.registerComponent('c', () => {}, { pasteHandler });
    manager.focus('c');

    manager.handleData('\x1b[200~hello world\x1b[201~');

    expect(pasteHandler).toHaveBeenCalledTimes(1);
    expect(pasteHandler.mock.calls[0][0]).toBe('hello world');
  });

  test('bracketed paste: multiple data chunks assemble into one paste', () => {
    const pasteHandler = mock(() => {});
    const manager = new InputManager();
    manager.registerComponent('c', () => {}, { pasteHandler });
    manager.focus('c');

    manager.handleData('\x1b[200~chunk one ');
    manager.handleData('chunk two ');
    manager.handleData('chunk three\x1b[201~');

    expect(pasteHandler).toHaveBeenCalledTimes(1);
    expect(pasteHandler.mock.calls[0][0]).toBe('chunk one chunk two chunk three');
  });

  test('bracketed paste: chars before and after paste are dispatched normally', () => {
    const pasteHandler = mock(() => {});
    const keyHandler = mock(() => true);
    const manager = new InputManager();
    manager.registerComponent('c', keyHandler, { pasteHandler });
    manager.focus('c');
    manager.handleKeyPress = mock(manager.handleKeyPress.bind(manager));

    manager.handleData('a\x1b[200~paste\x1b[201~b');

    expect(pasteHandler).toHaveBeenCalledTimes(1);
    expect(pasteHandler.mock.calls[0][0]).toBe('paste');
    // 'a' and 'b' should have reached the key handler
    const charKeys = keyHandler.mock.calls.map(c => c[0].char);
    expect(charKeys).toContain('a');
    expect(charKeys).toContain('b');
  });

  for (const [name, code] of [['Ctrl+C', '\x03'], ['Ctrl+D', '\x04']]) {
    test(`bracketed paste: ${name} leaves an unterminated paste`, () => {
      const pasteHandler = mock(() => {});
      const keyHandler = mock(() => true);
      const onExit = mock(() => {});
      const manager = new InputManager({ onExit });
      manager.registerComponent('c', keyHandler, { pasteHandler });

      manager.handleData('\x1b[200~never ending');
      manager.handleData(code);

      expect(manager.pasteBuffer).toBeNull();
      expect(pasteHandler).not.toHaveBeenCalled();
      expect(onExit).toHaveBeenCalledTimes(code === '\x03' ? 1 : 0);

      manager.handleData('a');
      expect(keyHandler.mock.calls.at(-1)[0].char).toBe('a');
    });
  }

  test('bracketed paste: drops content over the limit without replaying it as keys', () => {
    const pasteHandler = mock(() => {});
    const keyHandler = mock(() => true);
    const manager = new InputManager();
    manager.registerComponent('c', keyHandler, { pasteHandler });

    manager.handleData('\x1b[200~' + 'x'.repeat(MAX_PASTE_LENGTH - 1));
    manager.handleData('yyy');
    manager.handleData('zzz\x1b[201~');

    expect(keyHandler).not.toHaveBeenCalled();
    const pasted = pasteHandler.mock.calls[0][0];
    expect(pasted).toHaveLength(MAX_PASTE_LENGTH);
    expect(pasted.endsWith('xy')).toBe(true);
  });

  test('escape sequences split at any point are a single key press', async () => {
    const sequence = '\x1b[1;2A';
    for (let i = 1; i < sequence.length; i++) {
      const manager = new InputManager();
      manager.handleKeyPress = mock(() => {});

      manager.handleData(sequence.slice(0, i));
      manager.handleData(sequence.slice(i));

      expect(manager.handleKeyPress.mock.calls).toEqual([[sequence]]);
    }
  });

  test('Escape right before an arrow keeps both keys', () => {
    const manager = new InputManager();
    manager.handleKeyPress = mock(() => {});

    manager.handleData('\x1b\x1b[A');

    expect(manager.handleKeyPress.mock.calls).toEqual([['\x1b'], ['\x1b[A']]);
  });

  test('Ctrl+C is not swallowed by an incomplete sequence', () => {
    const onExit = mock(() => {});
    const manager = new InputManager({ onExit });

    manager.handleData('\x1b[12');
    manager.handleData('\x03');

    expect(onExit).toHaveBeenCalledTimes(1);
  });

  test('an endless sequence does not grow the buffer', () => {
    for (const start of ['\x1b[', '\x1b[<']) {
      const manager = new InputManager();
      for (let i = 0; i < 100; i++) manager.handleData(i === 0 ? start : '1;1;');
      expect(manager.buffer.length).toBeLessThanOrEqual(64);
    }
  });

  test('disable cancels a pending Escape', async () => {
    const manager = new InputManager();
    manager.handleKeyPress = mock(() => {});
    manager.enabled = true;
    manager.handleData('\x1b');

    const { pause } = process.stdin;
    process.stdin.pause = () => {};
    manager.disable();
    process.stdin.pause = pause;
    await escapeDelay();

    expect(manager.handleKeyPress).not.toHaveBeenCalled();
  });

  test('bracketed paste: markers split at any point', () => {
    const data = '\x1b[200~pas\x1bte\x1b[201~z';
    for (let i = 1; i < data.length; i++) {
      const pasteHandler = mock(() => {});
      const keys = [];
      const manager = new InputManager();
      manager.registerComponent('c', (key) => { keys.push(key.char); }, { pasteHandler });

      manager.handleData(data.slice(0, i));
      manager.handleData(data.slice(i));

      expect(pasteHandler.mock.calls).toEqual([['pas\x1bte']]);
      expect(keys).toEqual(['z']);
    }
  });

  test('an emoji is a single key press', () => {
    const manager = new InputManager();
    manager.handleKeyPress = mock(() => {});

    manager.handleData('a👍');

    expect(manager.handleKeyPress.mock.calls).toEqual([['a'], ['👍']]);
  });

  test('drops the rest of a chunk once a key handler disables the input', () => {
    const manager = new InputManager();
    manager.enabled = true;
    manager.handleKeyPress = mock((char) => {
      if (char === 'b') manager.disable();
    });

    manager.handleData('abcd\x1b[A');

    expect(manager.handleKeyPress.mock.calls).toEqual([['a'], ['b']]);
    expect(manager.buffer).toBe('');
  });
});
