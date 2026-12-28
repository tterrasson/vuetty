/**
 * Tests for flexRenderers: size imposed to the children, and composition of
 * their outputs.
 */

import { test, expect, describe, mock } from 'bun:test';
import { TUINode } from '../../src/core/node.js';
import { renderFlexCol, renderFlexRow } from '../../src/core/flexRenderers.js';

function makeRowWithChildren(childrenSpecs, metricsChildren) {
  const row = new TUINode('row');
  for (const spec of childrenSpecs) {
    const child = new TUINode(spec.type);
    child.text = spec.text;
    row.appendChild(child);
  }
  row.cachedLayoutMetrics = {
    width: 40, height: 1, x: 0, y: 0, children: metricsChildren
  };
  return row;
}

/** Render a container and return the options its only child was rendered with */
function imposedOn(child, render, containerType) {
  const container = new TUINode(containerType);
  container.appendChild(child);
  container.cachedLayoutMetrics = {
    width: 40, height: 5, x: 0, y: 0, children: [{ width: 20, height: 5, x: 0, y: 0 }]
  };
  const props = { ...child.props };
  const renderChild = mock(() => 'x');

  render(container, 0, renderChild);

  // The size goes through the options, never through the props
  expect(child.props).toEqual(props);
  return renderChild.mock.calls[0][2];
}

const makeChild = (type, props = {}) => {
  const child = new TUINode(type);
  child.setProps(props);
  return child;
};

describe('size imposed to the children', () => {
  test('a column imposes its layout width and height to a flexible box', () => {
    expect(imposedOn(makeChild('box', { flex: 1 }), renderFlexCol, 'col'))
      .toEqual({ yOffset: 0, width: 20, height: 5 });
  });

  test('a column passes on the width imposed by its own parent', () => {
    const render = (node, depth, renderNode) => renderFlexCol(node, depth, renderNode, 33);

    expect(imposedOn(makeChild('textbox'), render, 'col')).toEqual({ yOffset: 0, width: 33 });
    // Unless the child has its own
    expect(imposedOn(makeChild('textbox', { width: 7 }), render, 'col')).toEqual({ yOffset: 0, width: 20 });
  });

  test('a row only imposes a width to the children that can follow it', () => {
    expect(imposedOn(makeChild('col'), renderFlexRow, 'row')).toEqual({ yOffset: 0, width: 20 });
    expect(imposedOn(makeChild('textbox', { flex: 1 }), renderFlexRow, 'row')).toEqual({ yOffset: 0, width: 20 });
    expect(imposedOn(makeChild('textbox'), renderFlexRow, 'row')).toEqual({ yOffset: 0 });
  });
});

describe('flexRenderers layout output', () => {
  test('renderFlexRow merges children horizontally using metrics x positions', () => {
    const row = makeRowWithChildren(
      [
        { type: 'textbox', text: 'aa' },
        { type: 'textbox', text: 'bb' }
      ],
      [
        { width: 2, height: 1, x: 0, y: 0 },
        { width: 2, height: 1, x: 10, y: 0 }
      ]
    );

    const renderNode = (node) => node.text;

    const output = renderFlexRow(row, 0, (child, _depth, opts) => renderNode(child));
    expect(output.split('\n')[0]).toBe('aa        bb');
  });

  test('renderFlexRow pads shorter children to the tallest item height', () => {
    const row = makeRowWithChildren(
      [
        { type: 'textbox', text: 'l1\nl2\nl3' },
        { type: 'textbox', text: 'x' }
      ],
      [
        { width: 2, height: 3, x: 0, y: 0 },
        { width: 1, height: 1, x: 5, y: 0 }
      ]
    );

    const output = renderFlexRow(row, 0, (child) => child.text);
    const lines = output.split('\n');
    expect(lines).toHaveLength(3);
    // Shorter item aligns to the top; rows are padded to the tallest item
    expect(lines[0]).toBe('l1   x');
    expect(lines[1]).toBe('l2   ');
    expect(lines[2]).toBe('l3   ');
  });

  test('renderFlexRow wraps items onto multiple rows when y differs', () => {
    const row = makeRowWithChildren(
      [
        { type: 'textbox', text: 'aa' },
        { type: 'textbox', text: 'bb' }
      ],
      [
        { width: 2, height: 1, x: 0, y: 0 },
        { width: 2, height: 1, x: 0, y: 1 }
      ]
    );
    row.props.flexWrap = 'wrap';

    const output = renderFlexRow(row, 0, (child) => child.text);
    expect(output.split('\n')).toEqual(['aa', 'bb']);
  });

  test('renderFlexRow applies vertical padding around content', () => {
    const row = makeRowWithChildren(
      [{ type: 'textbox', text: 'hi' }],
      [{ width: 2, height: 1, x: 0, y: 0 }]
    );
    row.props.padding = 1;

    const output = renderFlexRow(row, 0, (child) => child.text);
    expect(output.split('\n')).toEqual(['', 'hi', '']);
  });

  test('renderFlexCol joins children with gap lines', () => {
    const col = new TUINode('col');
    const a = new TUINode('textbox');
    a.text = 'aa';
    const b = new TUINode('textbox');
    b.text = 'bb';
    col.appendChild(a);
    col.appendChild(b);
    col.props.gap = 1;

    col.cachedLayoutMetrics = {
      width: 10, height: 4, x: 0, y: 0,
      children: [
        { width: 2, height: 1, x: 0, y: 0 },
        { width: 2, height: 1, x: 0, y: 2 }
      ]
    };

    const output = renderFlexCol(col, 0, (child) => child.text);
    expect(output.split('\n')).toEqual(['aa', '', 'bb']);
  });
});
