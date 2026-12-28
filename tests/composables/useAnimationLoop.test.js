import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test';
import { useAnimationLoop } from '../../src/composables/useAnimationLoop.js';
import { mountComposable } from '../helpers/test-utils.js';

describe('useAnimationLoop', () => {
  let interval;
  let animation;
  let unmount;

  beforeEach(() => {
    jest.useFakeTimers();
    interval = 100;
    ({ result: animation, unmount } = mountComposable(() => useAnimationLoop(() => interval)));
  });

  afterEach(() => {
    unmount();
    jest.useRealTimers();
  });

  test('advances one frame per interval once started', () => {
    expect(animation.frame.value).toBe(0);

    animation.start();
    animation.start(); // already running: no second timer
    expect(animation.frame.value).toBe(1);

    jest.advanceTimersByTime(200);
    expect(animation.frame.value).toBe(3);
  });

  test('restart applies a new interval and starts over', () => {
    animation.start();
    jest.advanceTimersByTime(200);

    interval = 10;
    animation.restart();
    expect(animation.frame.value).toBe(1);

    jest.advanceTimersByTime(20);
    expect(animation.frame.value).toBe(3);
  });

  test('stops on demand and on unmount', () => {
    animation.start();
    animation.stop();
    jest.advanceTimersByTime(500);
    expect(animation.isRunning()).toBe(false);
    expect(animation.frame.value).toBe(0);

    animation.start();
    unmount();
    jest.advanceTimersByTime(500);
    expect(animation.isRunning()).toBe(false);
    expect(animation.frame.value).toBe(0);
  });
});
