/**
 * Tests for the SFC compiler shared by the Bun and Rollup plugins
 */

import { describe, expect, test } from 'bun:test';
import { compileSFC, formatErrors } from '../../src/build/compiler-core.js';

describe('compileSFC', () => {
  test('compiles <script setup> with its template inlined', () => {
    const { code, errors, map } = compileSFC(
      '<script setup>\nimport Panel from "./Panel.vue";\nconst label = "hi";\n</script>\n<template><Panel>{{ label }}</Panel></template>',
      'App.vue'
    );

    expect(errors).toEqual([]);
    expect(code).toContain('export default');
    expect(code).toContain('_createBlock(Panel');
    expect(map).toBeDefined();
  });

  test('keeps the options of a plain <script>', () => {
    const { code, errors } = compileSFC('<script>\nexport default { name: "Plain" };\n</script>', 'Plain.vue');

    expect(errors).toEqual([]);
    expect(code).toContain('name: "Plain"');
  });

  test('passes compilerOptions to the template compiler', () => {
    const source = '<script setup>\nconst a = 1;\n</script><template><div><p>static</p></div></template>';

    expect(compileSFC(source, 'App.vue').code).toContain('CACHED');
    expect(compileSFC(source, 'App.vue', { compilerOptions: { hoistStatic: false } }).code).not.toContain('CACHED');
  });

  test('locates parse errors', () => {
    const { code, errors } = compileSFC('<script setup></script>\n<template><box></template>', 'Bad.vue');

    expect(code).toBe('');
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toStartWith('SFC Parse Error:');
    expect(errors[0].location).toMatchObject({ file: 'Bad.vue', line: 2 });
  });

  test('reports script errors', () => {
    const { code, errors } = compileSFC('<script setup>\nconst a = ;\n</script>', 'Bad.vue');

    expect(code).toBe('');
    expect(errors[0].message).toStartWith('Script/Template Compilation Error:');
    // Code frame, numbered from the start of the file
    expect(errors[0].message).toMatch(/2 +\| +const a = ;/);
    expect(errors[0].location).toEqual({ file: 'Bad.vue' });
  });

  test('requires a script block', () => {
    const { code, errors } = compileSFC('<template><box /></template>', 'NoScript.vue');

    expect(code).toBe('');
    expect(errors).toEqual([
      { message: 'SFC has no script or scriptSetup block', location: { file: 'NoScript.vue' } }
    ]);
  });

  test('never throws, even without a source', () => {
    const { code, errors } = compileSFC(undefined, 'Missing.vue');

    expect(code).toBe('');
    expect(errors).toHaveLength(1);
  });
});

test('formatErrors fills in the missing messages and locations', () => {
  const location = { file: 'Other.vue', line: 3, column: 1 };

  expect(formatErrors([{ message: 'oops', location }, {}], 'App.vue')).toEqual([
    { text: 'oops', location },
    { text: 'Unknown error', location: { file: 'App.vue' } }
  ]);
});
