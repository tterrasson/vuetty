import { describe, expect, test } from 'bun:test';
import { RenderPass } from '../../src/core/renderPass.js';

const region = (props) => ({ componentId: 'btn', x: 0, y: 0, width: 2, height: 1, depth: 0, nodeType: 'text', ...props });

describe('RenderPass', () => {
  test('ignores regions without surface', () => {
    const pass = new RenderPass();

    pass.registerClickRegion(region({ componentId: 'kept' }));
    pass.registerClickRegion(region({ width: 0 }));
    pass.registerClickRegion(region({ height: 0 }));

    expect(pass.clickRegions).toEqual([region({ componentId: 'kept' })]);
  });

  test('replays captured regions at another position, in another pass', () => {
    const first = new RenderPass();
    first.registerClickRegion(region({ componentId: 'outside' }));
    const start = first.clickRegions.length;
    first.registerClickRegion(region({ x: 4, y: 2 }));
    const snapshot = first.captureClickRegions(start, 3, 2);

    const second = new RenderPass();
    second.replayClickRegions(snapshot, 5, 7);

    expect(second.clickRegions).toEqual([region({ x: 6, y: 7 })]);
    expect(first.clickRegions[1]).toEqual(region({ x: 4, y: 2 }));
  });

  test('captures nothing when no region was registered in between', () => {
    expect(new RenderPass().captureClickRegions(0, 0, 0)).toBeNull();
  });
});
