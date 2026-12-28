import { afterEach, describe, expect, test } from 'bun:test';
import { cacheRegistry } from '../../src/infra/cacheRegistry.js';
import { textMeasurementCache } from '../../src/infra/textMeasurementCache.js';
import { measureText } from '../../src/utils/renderUtils.js';

describe('textMeasurementCache', () => {
  afterEach(() => textMeasurementCache.clear());

  test('keeps the measures of measureText()', () => {
    textMeasurementCache.clear();

    expect(measureText('日本')).toBe(4);

    expect(textMeasurementCache.get('日本')).toBe(4);
    expect(cacheRegistry.getStats().textMeasurement.textMeasurements).toBe(1);
  });

  test('is trusted when it has an answer, even 0', () => {
    textMeasurementCache.set('abc', 0);

    expect(measureText('abc')).toBe(0);
  });
});
