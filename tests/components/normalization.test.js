/**
 * Tests for item/option normalization across components
 * (falsy values like 0/false must not degrade to '[object Object]')
 */

import { describe, expect, test } from 'bun:test';
import List from '../../src/components/List.js';
import Tabs from '../../src/components/Tabs.js';
import { renderSelectInput } from '../../src/components/SelectInput.js';
import { runSetup } from '../helpers/test-utils.js';

describe('Item normalization edge cases', () => {
  test('List normalizes item with value 0 to label "0"', () => {
    const render = runSetup(List, { items: [{ value: 0 }, { value: false }] });
    const vnode = render();

    expect(vnode.props.items.map(i => i.label)).toEqual(['0', 'false']);
    expect(vnode.props.items.map(i => i.value)).toEqual([0, false]);
  });

  test('List keeps index fallback for items without value', () => {
    const render = runSetup(List, { items: [{ label: 'First' }, 'plain'] });
    const vnode = render();

    expect(vnode.props.items[0].value).toBe(0);
    expect(vnode.props.items[1].label).toBe('plain');
    expect(vnode.props.items[1].value).toBe('plain');
  });

  test('Tabs normalizes tab with value 0 to label "0"', () => {
    const render = runSetup(Tabs, { tabs: [{ value: 0 }, { value: false }] });
    const vnode = render();

    expect(vnode.props.tabs.map(t => t.label)).toEqual(['0', 'false']);
    expect(vnode.props.tabs.map(t => t.value)).toEqual([0, false]);
  });

  test('SelectInput renders option with falsy value correctly', () => {
    const result = renderSelectInput({
      options: [{ value: 0 }, { value: false }],
      modelValue: null,
      highlightedIndex: 0,
      height: 5
    });

    expect(result).toContain('0');
    expect(result).toContain('false');
    expect(result).not.toContain('[object Object]');
  });
});
