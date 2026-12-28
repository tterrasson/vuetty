/**
 * Dependency rules between the source layers
 */

import { describe, expect, test } from 'bun:test';
import { Glob } from 'bun';
import { posix } from 'node:path';

const SRC = new URL('../../src/', import.meta.url).pathname;

// Layers each one may import, besides itself
const ALLOWED = {
  infra: [],
  utils: ['infra'],
  effects: ['infra', 'utils'],
  core: ['infra', 'utils'],
  composables: ['infra', 'utils', 'effects', 'core'],
  components: ['infra', 'utils', 'effects', 'core', 'composables']
};

// The composition root assembles every layer
const EXCEPTIONS = ['core/vuetty.js', 'core/debugBootstrap.js'];

async function importedLayers(file) {
  const source = (await Bun.file(SRC + file).text())
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
  return [...source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)]
    .map(([, path]) => {
      if (path.startsWith('.')) return posix.join(posix.dirname(file), path).split('/')[0];
      return path.match(/^@(infra|utils|effects|core|composables|components)\//)?.[1];
    })
    .filter(Boolean);
}

describe('Source layers', () => {
  for (const [layer, allowed] of Object.entries(ALLOWED)) {
    test(`${layer} only imports ${allowed.join(', ') || 'itself'}`, async () => {
      const violations = [];
      for (const file of new Glob(`${layer}/**/*.js`).scanSync(SRC)) {
        if (EXCEPTIONS.includes(file)) continue;
        for (const imported of await importedLayers(file)) {
          if (imported !== layer && !allowed.includes(imported)) violations.push(`${file} -> ${imported}`);
        }
      }

      expect(violations).toEqual([]);
    });
  }
});
