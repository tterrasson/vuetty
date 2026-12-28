/**
 * Tests for the serialization of the debug server payloads
 */

import { afterEach, describe, expect, test } from 'bun:test';
import { h } from 'vue';
import { Box, TextBox } from '../../src/index.js';
import { serializeNodeTree, serializeViewport } from '../../src/debug/serializer.js';
import { createMockNode, createMockTextNode, createNodeTree } from '../helpers/test-utils.js';
import { findNode, mountApp, unmountApps } from '../helpers/mount.js';

afterEach(unmountApps);

describe('serializeNodeTree', () => {
  test('summarizes the props that are not primitive', () => {
    const node = createMockNode('box', {
      title: 'Hi', width: 3, border: false, color: null,
      items: [1, 2], style: { a: 1 }, onClick: () => {}
    });

    expect(serializeNodeTree(node).props).toEqual({
      title: 'Hi', width: 3, border: false, color: null,
      items: '[Array(2)]', style: '[Object]', onClick: '[Function]'
    });
  });

  test('omits what a node does not have', () => {
    const serialized = serializeNodeTree(createMockTextNode('hello'));

    expect(serialized).toMatchObject({ type: 'text', text: 'hello' });
    expect(serialized).not.toHaveProperty('props');
    expect(serialized).not.toHaveProperty('layout');
    expect(serialized).not.toHaveProperty('children');
  });

  test('stops at the maximum depth', () => {
    const tree = createNodeTree('a', [createNodeTree('b', [createNodeTree('c')])]);

    expect(serializeNodeTree(tree, 0, 1).children).toEqual([expect.objectContaining({ type: 'b', children: [] })]);
    expect(serializeNodeTree(null)).toBeNull();
  });

  test('reports the position and size computed by the layout', async () => {
    const app = await mountApp(() => h(Box, { width: 20 }, () => h(TextBox, () => 'hello')));

    expect(serializeNodeTree(findNode(app.rootContainer, 'textbox')).layout)
      .toEqual({ x: 1, y: 1, width: 18, height: 1 });
  });

  test('a serialized app is valid JSON', async () => {
    const app = await mountApp(() => h(Box, () => h(TextBox, () => 'hello')));
    const tree = serializeNodeTree(app.rootContainer);

    expect(JSON.parse(JSON.stringify(tree))).toMatchObject({ type: 'root', children: [{ type: 'box' }] });
  });
});

describe('serializeViewport', () => {
  test('fills in the defaults', () => {
    expect(serializeViewport({})).toEqual({
      scrollOffset: 0, contentHeight: 0, terminalHeight: 0, terminalWidth: 0,
      autoScrollToBottom: true, mouseWheelEnabled: true, mouseWheelScrollLines: 3,
      scrollIndicatorMode: 'reserved', mouseTrackingEnabled: true
    });
    expect(serializeViewport(null)).toBeNull();
  });

  test('keeps the options turned off', () => {
    const viewport = { autoScrollToBottom: false, mouseWheelEnabled: false, mouseTrackingEnabled: false };

    expect(serializeViewport(viewport)).toMatchObject(viewport);
  });
});
