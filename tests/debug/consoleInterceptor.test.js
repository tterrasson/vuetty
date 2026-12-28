/**
 * Tests for the console redirection to the debug server
 */

import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import { ConsoleInterceptor } from '../../src/debug/consoleInterceptor.js';

let captureEvent;
let interceptor;

beforeEach(() => {
  captureEvent = mock(() => {});
  interceptor = new ConsoleInterceptor({ captureEvent });
});

afterEach(() => {
  interceptor.deactivate();
});

describe('Console', () => {
  test('log, warn and error are redirected while active', () => {
    const { log, warn, error } = console;

    interceptor.activate();
    console.log('a', 1);
    console.warn('b');
    console.error('c');

    expect(captureEvent.mock.calls).toEqual([
      ['console.log', { args: ['a', '1'] }],
      ['console.warn', { args: ['b'] }],
      ['console.error', { args: ['c'] }]
    ]);

    interceptor.deactivate();
    expect([console.log, console.warn, console.error]).toEqual([log, warn, error]);
  });

  test('activating twice still restores the original console', () => {
    const { log } = console;

    interceptor.activate();
    interceptor.activate();
    interceptor.deactivate();

    expect(console.log).toBe(log);
    expect(interceptor.isActive).toBe(false);
  });
});

describe('serialize', () => {
  test('formats each kind of value', () => {
    expect(interceptor.serialize('text')).toBe('text');
    expect(interceptor.serialize(0)).toBe('0');
    expect(interceptor.serialize(false)).toBe('false');
    expect(interceptor.serialize(null)).toBe('null');
    expect(interceptor.serialize(undefined)).toBe('undefined');
    expect(interceptor.serialize({ a: 1 })).toBe('{\n  "a": 1\n}');
    expect(interceptor.serialize(new TypeError('nope'))).toStartWith('TypeError: nope\n');
  });

  test('survives circular references', () => {
    const value = {};
    value.self = value;

    expect(interceptor.serialize(value)).toBe('[object Object]');
  });
});

describe('Vue handlers', () => {
  test('the handlers of the user are still called', () => {
    const warnHandler = mock(() => {});
    const errorHandler = mock(() => {});
    const app = { config: { warnHandler, errorHandler } };
    const error = new Error('boom');
    interceptor.interceptVueWarnings(app);

    app.config.warnHandler('careful', null, 'trace');
    app.config.errorHandler(error, null, 'render');

    expect(warnHandler).toHaveBeenCalledWith('careful', null, 'trace');
    expect(errorHandler).toHaveBeenCalledWith(error, null, 'render');
    expect(captureEvent).toHaveBeenCalledTimes(2);
  });

  test('warnings and errors are reported with their component', () => {
    const app = { config: {} };
    const error = new Error('boom');
    interceptor.interceptVueWarnings(app);

    app.config.warnHandler('careful', { $options: { name: 'Panel' } }, 'at <Panel>');
    app.config.errorHandler(error, { __name: 'Page' }, 'render');
    app.config.errorHandler('just a string');

    expect(captureEvent.mock.calls).toEqual([
      ['vue.warn', { message: 'careful', trace: 'at <Panel>', component: 'Panel' }],
      ['vue.error', { message: 'boom', stack: error.stack, info: 'render', component: 'Page' }],
      ['vue.error', { message: 'just a string', stack: '', info: '', component: 'Anonymous' }]
    ]);
  });
});
