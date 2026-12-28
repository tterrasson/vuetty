/**
 * Tests for Spinner component
 */

import { test, expect, describe } from 'bun:test';
import chalk from 'chalk';
import { renderSpinner, SPINNER_FRAMES } from '../../src/components/Spinner.js';
import { stripAnsi } from '../helpers/test-utils.js';

describe('Spinner component', () => {
  describe('SPINNER_FRAMES', () => {
    test('contains all spinner types', () => {
      expect(SPINNER_FRAMES).toHaveProperty('dots');
      expect(SPINNER_FRAMES).toHaveProperty('line');
      expect(SPINNER_FRAMES).toHaveProperty('arc');
      expect(SPINNER_FRAMES).toHaveProperty('arrow');
      expect(SPINNER_FRAMES).toHaveProperty('bounce');
      expect(SPINNER_FRAMES).toHaveProperty('clock');
      expect(SPINNER_FRAMES).toHaveProperty('box');
    });

    test('dots spinner has frames', () => {
      expect(SPINNER_FRAMES.dots.length).toBeGreaterThan(0);
      expect(Array.isArray(SPINNER_FRAMES.dots)).toBe(true);
    });

    test('line spinner has 4 frames', () => {
      expect(SPINNER_FRAMES.line).toEqual(['-', '\\', '|', '/']);
    });

    test('arc spinner has frames', () => {
      expect(SPINNER_FRAMES.arc.length).toBeGreaterThan(0);
    });

    test('all spinner types have at least one frame', () => {
      Object.values(SPINNER_FRAMES).forEach(frames => {
        expect(frames.length).toBeGreaterThan(0);
      });
    });
  });

  describe('renderSpinner', () => {
    test('renders spinner with default type', () => {
      const result = renderSpinner({ frame: 0 });
      const stripped = stripAnsi(result);

      expect(result).toBeTruthy();
      expect(typeof result).toBe('string');
      expect(stripped.length).toBeGreaterThan(0);
    });

    test('renders dots spinner', () => {
      const result = renderSpinner({ type: 'dots', frame: 0 });
      const stripped = stripAnsi(result);

      expect(SPINNER_FRAMES.dots).toContain(stripped.trim().split(' ')[0]);
    });

    test('renders line spinner', () => {
      const result = renderSpinner({ type: 'line', frame: 0 });
      const stripped = stripAnsi(result);

      expect(SPINNER_FRAMES.line).toContain(stripped.trim().split(' ')[0]);
    });

    test('renders arc spinner', () => {
      const result = renderSpinner({ type: 'arc', frame: 0 });
      const stripped = stripAnsi(result);

      expect(SPINNER_FRAMES.arc).toContain(stripped.trim().split(' ')[0]);
    });

    test('renders arrow spinner', () => {
      const result = renderSpinner({ type: 'arrow', frame: 0 });
      const stripped = stripAnsi(result);

      expect(result).toBeTruthy();
      expect(typeof result).toBe('string');
      expect(SPINNER_FRAMES.arrow).toContain(stripped.trim().split(' ')[0]);
    });

    test('renders bounce spinner', () => {
      const result = renderSpinner({ type: 'bounce', frame: 0 });
      const stripped = stripAnsi(result);

      expect(result).toBeTruthy();
      expect(typeof result).toBe('string');
      expect(SPINNER_FRAMES.bounce).toContain(stripped.trim().split(' ')[0]);
    });

    test('renders clock spinner', () => {
      const result = renderSpinner({ type: 'clock', frame: 0 });
      const stripped = stripAnsi(result);

      expect(result).toBeTruthy();
      expect(typeof result).toBe('string');
      expect(SPINNER_FRAMES.clock).toContain(stripped.trim().split(' ')[0]);
    });

    test('renders box spinner', () => {
      const result = renderSpinner({ type: 'box', frame: 0 });
      const stripped = stripAnsi(result);

      expect(result).toBeTruthy();
      expect(typeof result).toBe('string');
      expect(SPINNER_FRAMES.box).toContain(stripped.trim().split(' ')[0]);
    });

    test('cycles through frames', () => {
      const frames = Array.from({ length: 6 }, (_, frame) => renderSpinner({ type: 'line', frame }));

      expect(frames).toEqual(['-', '\\', '|', '/', '-', '\\']);
    });

    test('renders with label on right', () => {
      const result = renderSpinner({
        type: 'dots',
        frame: 0,
        label: 'Loading...',
        labelPosition: 'right'
      });
      const stripped = stripAnsi(result);

      expect(stripped).toContain('Loading...');
    });

    test('renders with label on left', () => {
      const result = renderSpinner({
        type: 'dots',
        frame: 0,
        label: 'Processing',
        labelPosition: 'left'
      });
      const stripped = stripAnsi(result);

      expect(stripped).toContain('Processing');
    });

    test('renders without label', () => {
      const result = renderSpinner({
        type: 'dots',
        frame: 0,
        label: ''
      });
      const stripped = stripAnsi(result);

      expect(result).toBeTruthy();
      expect(typeof result).toBe('string');
      expect(SPINNER_FRAMES.dots).toContain(stripped.trim());
    });

    test('applies color styling', () => {
      expect(renderSpinner({ type: 'dots', color: 'blue' })).toBe(chalk.blue('⠋'));
    });

    test('applies bold styling', () => {
      expect(renderSpinner({ type: 'dots', bold: true })).toBe(chalk.bold('⠋'));
    });

    test('applies multiple styles, to the label too', () => {
      const result = renderSpinner({ type: 'dots', label: 'Loading', color: 'cyan', bold: true, italic: true });

      expect(result).toBe(chalk.bold.italic.cyan('⠋ Loading'));
    });
  });

  describe('edge cases', () => {
    test('handles invalid spinner type gracefully', () => {
      const result = renderSpinner({
        type: 'invalid',
        frame: 0
      });
      const stripped = stripAnsi(result);

      expect(result).toBeTruthy();
      expect(typeof result).toBe('string');
      expect(stripped.length).toBeGreaterThan(0);
    });

    test('handles large frame numbers', () => {
      const result = renderSpinner({
        type: 'dots',
        frame: 100
      });
      const stripped = stripAnsi(result);

      expect(result).toBeTruthy();
      expect(typeof result).toBe('string');
      expect(SPINNER_FRAMES.dots).toContain(stripped.trim());
    });

    test('handles very long labels', () => {
      const longLabel = 'A'.repeat(100);
      const result = renderSpinner({
        type: 'dots',
        frame: 0,
        label: longLabel
      });
      const stripped = stripAnsi(result);

      expect(stripped).toContain('A');
    });
  });
});
