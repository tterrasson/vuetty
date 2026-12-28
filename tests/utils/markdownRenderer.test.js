/**
 * Tests for the markdown rendering, from real marked tokens
 */

import { describe, expect, spyOn, test } from 'bun:test';
import { marked } from 'marked';
import {
  extractTextFromTokens,
  flattenInlineTokensToString,
  renderBlockquote,
  renderCodeBlock,
  renderInlineTokens,
  renderList,
  renderParagraphWithStyles,
  renderTable
} from '../../src/utils/markdownRenderer.js';
import { stripAnsi } from '../helpers/test-utils.js';

const components = {
  Box: { name: 'Box' },
  TextBox: { name: 'TextBox' },
  Newline: { name: 'Newline' }
};

const PROPS = {
  strongColor: 'red',
  emphasisColor: 'green',
  codeColor: 'yellow',
  codeBg: 'black',
  linkColor: 'blue',
  listBulletColor: 'magenta',
  tableHeaderColor: 'cyan',
  tableBorderColor: 'gray',
  blockquoteBorderColor: 'white'
};

/** First block token of a markdown source */
const parse = (source) => marked.lexer(source)[0];

const textOf = (vnode) => {
  if (vnode.type === components.Newline) return '\n';
  const content = vnode.children.default();
  return typeof content === 'string' ? content : [content].flat().map(textOf).join('');
};

const linesOf = (vnodes) => stripAnsi(vnodes.map(textOf).join('')).split('\n');

/** Style of the first element with this text */
const styleOf = (vnodes, text) => {
  const { key, ...style } = vnodes.find(vnode => vnode.type === components.TextBox && textOf(vnode) === text).props ?? {};
  return style;
};

describe('Inline styles', () => {
  const render = (source, props = PROPS) => renderInlineTokens(parse(source).tokens, components, props);

  test.each([
    ['**x**', 'x', { bold: true, color: 'red' }],
    ['*x*', 'x', { italic: true, color: 'green' }],
    ['`x`', ' x ', { color: 'yellow', bg: 'black' }],
    ['[x](http://a.b)', 'x (http://a.b)', { color: 'blue', underline: true }],
    ['~~x~~', '~~x~~', { dim: true }],
    ['x', 'x', {}]
  ])('%s', (source, text, style) => {
    expect(styleOf(render(source), text)).toEqual(style);
  });

  test('nested styles add up, the innermost color wins', () => {
    expect(styleOf(render('**a *b***'), 'b')).toEqual({ bold: true, italic: true, color: 'green' });
  });

  test('the background applies to every segment that has none', () => {
    const vnodes = render('a **b** `c`', { ...PROPS, bg: 'white' });

    expect(styleOf(vnodes, 'a ')).toEqual({ bg: 'white' });
    expect(styleOf(vnodes, 'b')).toMatchObject({ bg: 'white', bold: true });
    expect(styleOf(vnodes, ' c ')).toMatchObject({ bg: 'black' });
  });

  test('a hard break is a new line', () => {
    expect(linesOf(render('a  \nb'))).toEqual(['a', 'b']);
  });

  test('unknown tokens are shown as written', () => {
    expect(linesOf(renderInlineTokens([{ type: 'custom', raw: '<b>' }], components, {}))).toEqual(['<b>']);
  });
});

describe('Paragraphs', () => {
  const render = (source, width) => renderParagraphWithStyles(parse(source), components, PROPS, width);

  test('wrap between words, keeping the styles', () => {
    const vnodes = render('one **two three** four', 9);

    expect(linesOf(vnodes).map(line => line.trimEnd())).toEqual(['one two', 'three', 'four', '']);
    expect(styleOf(vnodes, 'three')).toEqual({ bold: true, color: 'red' });
  });

  test('split the words longer than a line', () => {
    expect(linesOf(render('abcdefgh', 3))).toEqual(['abc', 'def', 'gh', '']);
  });

  test('measure wide characters', () => {
    expect(linesOf(render('日本語', 4))).toEqual(['日本', '語', '']);
  });

  test('do not wrap without a width', () => {
    for (const width of [undefined, 0]) {
      expect(linesOf(render('one two three four', width))).toEqual(['one two three four', '']);
    }
  });
});

describe('Lists', () => {
  const render = (source, width) => renderList(parse(source), components, PROPS, 0, width);

  test('bullets, numbers and tasks', () => {
    expect(linesOf(render('- a\n- b'))).toEqual(['• a', '• b', '']);
    expect(linesOf(render('3. a\n4. b'))).toEqual(['3. a', '4. b', '']);
    expect(styleOf(render('- a'), '• ')).toEqual({ color: 'magenta' });

    const tasks = linesOf(render('- [x] done\n- [ ] todo'));
    expect(tasks[0]).toStartWith('[✓] • ');
    expect(tasks[0]).toEndWith('done');
    expect(tasks[1]).toStartWith('[ ] • ');
  });

  test('nested lists are indented', () => {
    expect(linesOf(render('- a\n  - b\n    - c\n- d')).filter(Boolean)).toEqual(['• a', '  • b', '    • c', '• d']);
  });

  test('wrapped items are aligned with their text', () => {
    expect(linesOf(render('- one two three', 9)).map(line => line.trimEnd())).toEqual(['• one two', '  three', '']);
    expect(linesOf(render('- a\n  - one two three', 11)).map(line => line.trimEnd()).filter(Boolean))
      .toEqual(['• a', '  • one two', '    three']);
  });

  test('items separated by blank lines have paragraphs', () => {
    const source = '- one **two**\n\n- three';

    for (const width of [undefined, 40]) {
      expect(linesOf(render(source, width)).filter(Boolean)).toEqual(['• one two', '• three']);
    }
  });

  test('narrow or deeply nested lists terminate without hanging', () => {
    const source = '- a\n  - b\n    - c\n      - deep text';
    expect(linesOf(render(source, 4)).join('\n')).toContain('deep text');
  });
});

describe('Code blocks', () => {
  const render = (source, width) => renderCodeBlock(parse(source), components, PROPS, width);

  test('are highlighted in a box, below their language', () => {
    const vnodes = render('```js\nconst a = 1;\n```', 30);
    const box = vnodes.at(-1);

    expect(styleOf(vnodes, '[js]')).toEqual({ color: 'yellow', dim: true });
    expect(box.type).toBe(components.Box);
    expect(box.props).toMatchObject({ border: true, padding: 1, color: 'gray', bg: 'black', width: 30 });
    expect(stripAnsi(textOf(box))).toBe('const a = 1;');
  });

  test('have no label without a language', () => {
    const vnodes = render('```\nplain\n```');

    expect(vnodes).toHaveLength(1);
    expect(vnodes[0].props).not.toHaveProperty('width');
  });

  test('wrap to the box', () => {
    expect(linesOf(render('```\nabcdefgh\n```', 8))).toEqual(['abcd', 'efgh']);
  });

  test('an unknown language is not highlighted', () => {
    // highlight.js logs it
    const consoleError = spyOn(console, 'error').mockImplementation(() => {});
    const code = render('```nolang\nconst a = 1;\n```').at(-1).children.default();
    consoleError.mockRestore();

    expect(textOf(code)).toBe('const a = 1;');
    expect(code.props).toMatchObject({ color: 'yellow' });
  });
});

test('Blockquotes draw their content in a box, without trailing lines', () => {
  const widths = [];
  const renderToken = (token, _components, _props, _render, width) => {
    widths.push(width);
    return renderParagraphWithStyles(token, components, PROPS, width);
  };
  const box = renderBlockquote(parse('> one two'), components, PROPS, renderToken, 12);

  expect(widths).toEqual([8]);
  expect(box.props).toMatchObject({ border: true, padding: 1, color: 'white', width: 12 });
  expect(linesOf(box.children.default())).toEqual(['one two']);
});

describe('Tables', () => {
  const token = parse('| Name | **Role** |\n|---|---|\n| Bob | dev |\n| Al | |');

  test('columns fit their widest cell', () => {
    const vnodes = renderTable(token, components, PROPS);

    expect(linesOf(vnodes)).toEqual([
      '┌──────┬──────┐',
      '│ Name │ Role │',
      '├──────┼──────┤',
      '│ Bob  │ dev  │',
      '│ Al   │      │',
      '└──────┴──────┘'
    ]);
    expect(styleOf(vnodes, ' Name ')).toEqual({ color: 'cyan', bold: true });
    expect(styleOf(vnodes, ' Bob  ')).toEqual({});
    expect(styleOf(vnodes, '│')).toEqual({ color: 'gray' });
  });

  test('columns shrink to the available width', () => {
    const lines = linesOf(renderTable(token, components, PROPS, 13));

    expect(new Set(lines.map(line => line.length))).toEqual(new Set([13]));
    expect(lines[1]).toBe('│ Na… │ Ro… │');
  });
});

describe('Plain text', () => {
  test('extractTextFromTokens reads nested tokens', () => {
    expect(extractTextFromTokens(parse('a **b** `c`').tokens)).toBe('a b c');
    expect(extractTextFromTokens([{ tokens: [{ text: 'x' }] }, { raw: 'y' }])).toBe('xy');
    expect(extractTextFromTokens(null)).toBe('');
  });

  test('flattenInlineTokensToString keeps what the styles add', () => {
    expect(flattenInlineTokensToString(parse('a **b** `c` [d](u)').tokens)).toBe('a b  c  d (u)');
  });
});
