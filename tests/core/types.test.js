/**
 * Contract between the hand-written type declarations and the JS they describe
 */

import { describe, expect, test } from 'bun:test';
import * as vuetty from '../../src/index.js';
import * as bunLoader from '../../src/build/bun-loader.js';
import * as rollupPlugin from '../../src/rollup-plugin/index.js';

const read = (path) => Bun.file(new URL(`../../src/${path}`, import.meta.url)).text();

function declaredValues(source) {
  return [...source.matchAll(/^export (?:declare )?(?:const|function|class) (\w+)/gm)]
    .map(match => match[1])
    .sort();
}

/** Parse the `components` block of the Theme interface: { box: ['color', 'bg'], ... } */
function declaredThemeComponents(source) {
  const block = source.match(/export interface Theme \{[\s\S]*?\n {2}components\?: \{\n([\s\S]*?)\n {2}\};/)[1];
  return Object.fromEntries(
    [...block.matchAll(/^ {4}(\w+)\?: \{\n([\s\S]*?)^ {4}\};/gm)].map(([, name, body]) => [
      name,
      [...body.matchAll(/^ {6}(\w+)\?:/gm)].map(match => match[1])
    ])
  );
}

describe('Type declarations', () => {
  for (const [path, module] of [
    ['index.d.ts', vuetty],
    ['build/bun-loader.d.ts', bunLoader],
    ['rollup-plugin/index.d.ts', rollupPlugin]
  ]) {
    test(`${path} declares only values that exist`, async () => {
      const exported = Object.keys(module);
      const missing = declaredValues(await read(path)).filter(name => !exported.includes(name));

      expect(missing).toEqual([]);
    });
  }

  test('index.d.ts declares every exported value', async () => {
    const declared = declaredValues(await read('index.d.ts'));

    expect(Object.keys(vuetty).filter(name => !declared.includes(name))).toEqual([]);
  });

  test('Theme declares every default component color', async () => {
    const declared = declaredThemeComponents(await read('index.d.ts'));

    for (const [name, defaults] of Object.entries(vuetty.DEFAULT_THEME.components)) {
      expect(declared).toHaveProperty(name);
      expect(declared[name]).toEqual(expect.arrayContaining(Object.keys(defaults)));
    }
  });
});
