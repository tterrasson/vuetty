import { beforeEach, describe, expect, mock, test } from 'bun:test';
import { ClickRouter } from '../../src/core/clickRouter.js';
import { TUINode } from '../../src/core/node.js';

describe('ClickRouter', () => {
  let router;
  let onHandled;

  beforeEach(() => {
    const root = new TUINode('root');
    root._clickRegions = [{ componentId: 'btn', x: 0, y: 5, width: 4, height: 1, depth: 0, nodeType: 'button' }];
    onHandled = mock(() => {});
    router = new ClickRouter({
      maxRegions: 10,
      maxHandlers: 2,
      root,
      viewport: { scrollOffset: 3, terminalHeight: 10 },
      onHandled,
      capture: () => {}
    });
  });

  test('sends the release to the pressed component, wherever it happens', () => {
    const handler = mock(() => {});
    router.register('btn', handler);

    expect(router.press({ action: 'left_click', x: 1, y: 3 })).toBe(true);
    expect(router.release({ action: 'left_release', x: 9, y: 9 })).toBe(true);
    expect(router.release({ action: 'left_release', x: 9, y: 9 })).toBe(false);

    expect(handler.mock.calls.map(([event]) => event.action)).toEqual(['left_click', 'left_release']);
    expect(onHandled).toHaveBeenCalledTimes(2);
  });

  test('a click next to the component reaches nobody', () => {
    router.register('btn', mock(() => {}));

    expect(router.press({ action: 'left_click', x: 1, y: 4 })).toBe(false);
    expect(onHandled).not.toHaveBeenCalled();
  });

  test('an event the component does not use is not handled', () => {
    router.register('btn', () => undefined);

    expect(router.dispatch({ action: 'wheel_up', x: 1, y: 3 })).toBe(false);
  });

  test('drops the oldest handlers over the limit, registering again counts as new', () => {
    router.register('a', () => {});
    router.register('b', () => {});
    router.register('a', () => {});
    router.register('c', () => {});

    expect([...router.handlers.keys()]).toEqual(['a', 'c']);
  });

  test('follows the scroll offset once synced', () => {
    router.refresh();
    router.viewport.scrollOffset = 0;
    router.syncScroll();

    expect(router.hitTest(1, 6)).toBe('btn');
  });
});
