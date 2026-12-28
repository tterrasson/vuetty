import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import { TUINode } from '../../src/core/node.js';
import { renderNode, renderToString } from '../../src/core/render.js';
import { RenderPass } from '../../src/core/renderPass.js';
import { renderHandlerRegistry } from '../../src/core/renderHandlers.js';

const CUSTOM_HANDLER_TYPE = 'unit-test-render-handler';

describe('render core', () => {
  beforeEach(() => {
    renderHandlerRegistry.unregister(CUSTOM_HANDLER_TYPE);
  });

  afterEach(() => {
    renderHandlerRegistry.unregister(CUSTOM_HANDLER_TYPE);
  });

  test('renderNode handles null and comment nodes', () => {
    expect(renderNode(null)).toBe('');

    const comment = new TUINode('comment');
    comment.text = 'ignored';
    expect(renderNode(comment)).toBe('');
  });

  test('renderNode uses registered handler and caches output', () => {
    const handler = { render: mock((ctx) => `x:${ctx.absX},y:${ctx.absY},row:${ctx.inRow}`) };
    renderHandlerRegistry.register(CUSTOM_HANDLER_TYPE, handler);

    const node = new TUINode(CUSTOM_HANDLER_TYPE);
    node.cachedLayoutMetrics = { x: 3 };
    const output = renderNode(node, 2, {
      parentAbsX: 5,
      parentAbsY: 7,
      yOffset: 4,
      inRow: true
    });

    expect(output).toBe('x:8,y:11,row:true');
    expect(handler.render).toHaveBeenCalledTimes(1);
    expect(node.cachedOutput).toBe(output);
    expect(node.isDirty).toBe(false);
  });

  test('renderNode falls back to node text when no handler exists', () => {
    const parent = new TUINode('unknown-parent');
    parent.text = 'parent';

    const child = new TUINode('text');
    child.text = 'child';
    parent.appendChild(child);

    expect(renderNode(parent)).toBe('parent');
  });

  test('renderNode reuses cached output and registers clickable region dimensions from output', () => {
    const node = new TUINode('cached');
    node.props._clickable = true;
    node.props._componentId = 'cached-btn';
    node.cachedLayoutMetrics = { x: 2 };
    node.cachedOutput = 'ok\nxy';
    node.isDirty = false;
    node.childrenDirty = false;

    const pass = new RenderPass();
    const output = renderNode(node, 1, {
      parentAbsX: 3,
      parentAbsY: 4,
      yOffset: 5,
      pass
    });

    expect(output).toBe('ok\nxy');
    expect(pass.clickRegions).toEqual([{
      componentId: 'cached-btn',
      x: 5,
      y: 9,
      width: 2,
      height: 2,
      depth: 1,
      nodeType: 'cached'
    }]);

    expect(pass.stats).toMatchObject({ totalNodes: 1, skippedNodes: 1 });
  });

  test('renderNode falls back to cached layout metrics for empty cached output', () => {
    const node = new TUINode('cached-empty');
    node.props._clickable = true;
    node.props._componentId = 'empty-btn';
    node.cachedLayoutMetrics = { x: 1, width: 6, height: 2 };
    node.cachedOutput = '';
    node.isDirty = false;
    node.childrenDirty = false;

    const pass = new RenderPass();
    const output = renderNode(node, 0, {
      parentAbsX: 2,
      parentAbsY: 1,
      pass
    });

    expect(output).toBe('');
    expect(pass.clickRegions).toEqual([{
      componentId: 'empty-btn',
      x: 3,
      y: 1,
      width: 6,
      height: 2,
      depth: 0,
      nodeType: 'cached-empty'
    }]);
  });

  test('renderToString renders root children, skips comments, and appends final newline', () => {
    const root = new TUINode('root');

    const first = new TUINode('text');
    first.text = 'line1';

    const comment = new TUINode('comment');
    comment.text = 'skip';

    const second = new TUINode('text');
    second.text = 'line2';
    second.props._clickable = true;
    second.props._componentId = 'line2-btn';
    second.cachedLayoutMetrics = { x: 4 };

    root.appendChild(first);
    root.appendChild(comment);
    root.appendChild(second);

    const output = renderToString(root);

    expect(output).toBe('line1\nline2\n');
    expect(root._clickRegions).toEqual([{
      componentId: 'line2-btn',
      x: 4,
      y: 1,
      width: 5,
      height: 1,
      depth: 0,
      nodeType: 'text'
    }]);
    expect(root._renderStats).toMatchObject({ totalNodes: 2, skippedNodes: 0 });
    expect(root._renderStats.renderTime).toBeGreaterThanOrEqual(0);
  });

  test('an output rendered for another size is not reused', () => {
    renderHandlerRegistry.register(CUSTOM_HANDLER_TYPE, {
      render: (ctx) => `${ctx.getEffectiveWidth()}x${ctx.imposedHeight}`
    });
    const node = new TUINode(CUSTOM_HANDLER_TYPE);
    node.props.width = 9;

    expect(renderNode(node, 0, { width: 20, height: 2 })).toBe('20x2');
    expect(renderNode(node, 0, { width: 30, height: 2 })).toBe('30x2');
    expect(renderNode(node, 0, { width: 30, height: 3 })).toBe('30x3');
    expect(renderNode(node)).toBe('9xundefined');
    expect(node.props).toEqual({ width: 9 });
  });

  test('a render started during another one does not disturb it', () => {
    const clickable = (id) => {
      const node = new TUINode('text');
      node.text = id;
      node.clickable = true;
      node.componentId = id;
      return node;
    };
    const inner = new TUINode('root');
    inner.appendChild(clickable('inner'));
    renderHandlerRegistry.register(CUSTOM_HANDLER_TYPE, { render: () => renderToString(inner).trim() });

    const outer = new TUINode('root');
    outer.appendChild(clickable('before'));
    outer.appendChild(new TUINode(CUSTOM_HANDLER_TYPE));
    outer.appendChild(clickable('after'));
    renderToString(outer);

    expect(outer._clickRegions.map(region => region.componentId)).toEqual(['before', 'after']);
    expect(inner._clickRegions.map(region => region.componentId)).toEqual(['inner']);
    expect(outer._renderStats.totalNodes).toBe(3);
  });

  test('a failed render leaves no region behind for the next one', () => {
    let fail = true;
    renderHandlerRegistry.register(CUSTOM_HANDLER_TYPE, {
      render: () => {
        if (fail) throw new Error('boom');
        return 'ok';
      }
    });
    const root = new TUINode('root');
    const node = new TUINode(CUSTOM_HANDLER_TYPE);
    node.clickable = true;
    node.componentId = 'btn';
    root.appendChild(node);

    expect(() => renderToString(root)).toThrow('boom');
    fail = false;
    renderToString(root);

    expect(root._clickRegions).toHaveLength(1);
  });
});
