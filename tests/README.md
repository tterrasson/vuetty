# Vuetty Tests

This directory contains unit tests for the Vuetty TUI library.

## Structure

```
tests/
├── setup.js          # Global test configuration
├── helpers/
│   ├── test-utils.js # Reusable test utilities
│   └── mount.js      # Mount real apps: Vue, layout, rendering, input
├── fixtures/         # .vue files compiled by the tests
├── build/            # SFC compiler and Bun plugin
├── rollup-plugin/    # Rollup plugin
├── debug/            # Debug server
├── infra/            # Caches and their configuration
├── core/             # Rendering, layout, input, app lifecycle
├── composables/
├── effects/
├── utils/
└── components/       # UI components
```

## Running Tests

### All tests
```bash
bun test
```

### Specific file
```bash
bun test tests/core/node.test.js
```

### Specific directory
```bash
bun test tests/core/
```

### Watch mode (re-run on changes)
```bash
bun test --watch
```

## Writing New Tests

### Basic test structure

```javascript
import { test, expect, describe } from 'bun:test';
import { myModule } from '../../src/myModule.js';

describe('MyModule', () => {
  test('does something', () => {
    const result = myModule.doSomething();
    expect(result).toBe('expected value');
  });
});
```

### Using helpers

```javascript
import { stripAnsi, createMockNode } from '../helpers/test-utils.js';

test('test with helpers', () => {
  const node = createMockNode('div', { color: 'red' });
  const output = renderSomething(node);
  expect(stripAnsi(output)).toBe('plain text');
});
```

### Testing a mounted app

```javascript
import { mountApp, pressKey, screenText, unmountApps } from '../helpers/mount.js';

afterEach(unmountApps);

test('selects an option', async () => {
  const onChange = mock(() => {});
  const app = await mountApp(() => h(Checkbox, { options: ['a', 'b'], onChange }));
  expect(screenText(app)).toContain('[ ] a');

  await pressKey(app, ' ');
  expect(onChange).toHaveBeenCalledWith(['a']);
});
```

### Testing styles

Compare with the chalk style expected, `stripAnsi()` would hide any regression:

```javascript
expect(renderSpinner({ color: 'blue' })).toBe(chalk.blue('⠋'));
```

## Code Coverage

To generate a coverage report:

```bash
bun test --coverage
```

## Debugging

To debug a test:

```javascript
test('debug example', () => {
  const value = someFunction();
  console.log('Debug:', value); // Displays in console
  expect(value).toBe(expected);
});
```
