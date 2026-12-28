/**
 * Tests for the Rollup plugin, through real Rollup builds
 */

import { describe, expect, test } from 'bun:test';
import { rollup } from 'rollup';
import { vuettyPlugin } from '../../src/rollup-plugin/index.js';

const fixture = (name) => Bun.fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));

async function build(input, options) {
  const bundle = await rollup({ input, external: id => id !== input, plugins: [vuettyPlugin(options)] });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  return output[0].code;
}

describe('vuettyPlugin', () => {
  test('bundles .vue files as components', async () => {
    const code = await build(fixture('Greeting.vue'));

    expect(code).toMatch(/import \{.*\bref\b.*\} from 'vue'/);
    expect(code).toContain('createBlock(unref(TextBox)');
    expect(code).toMatch(/export \{ \w+ as default \}/);
  });

  test('fails the build on a compilation error, naming the file', async () => {
    await expect(build(fixture('Broken.vue'))).rejects.toThrow(/Vuetty SFC compilation failed[\s\S]*Broken\.vue$/);
  });

  test('leaves the other files to the other plugins', () => {
    const plugin = vuettyPlugin();

    expect(plugin.load('/src/main.js')).toBeNull();
    expect(plugin.transform('__VUE_OPTIONS_API__', '/src/App.vue')).toBeNull();
    expect(plugin.transform('__VUE_OPTIONS_API__', '/src/style.css')).toBeNull();
  });
});

describe('Vue feature flags', () => {
  const source = 'if (__VUE_PROD_DEVTOOLS__ || __VUE_PROD_DEVTOOLS__) a(__VUE_OPTIONS_API__);';

  test('every occurrence is replaced in scripts', () => {
    for (const extension of ['js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs']) {
      expect(vuettyPlugin().transform(source, `/vue.${extension}`)).toEqual({
        code: 'if (false || false) a(true);',
        map: null
      });
    }
  });

  test('can be overridden and extended', () => {
    const plugin = vuettyPlugin({ featureFlags: { __VUE_PROD_DEVTOOLS__: 'true', __CUSTOM__: '1' } });

    expect(plugin.transform(source, '/vue.js').code).toBe('if (true || true) a(true);');
    expect(plugin.transform('__CUSTOM__', '/vue.js').code).toBe('1');
  });

  test('a script without flags is left untouched', () => {
    expect(vuettyPlugin().transform('const a = 1;', '/main.js')).toBeNull();
  });
});
