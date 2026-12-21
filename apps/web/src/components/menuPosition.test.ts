import { describe, expect, it } from 'vitest';
import { computeMenuCoords } from './menuPosition';

describe('computeMenuCoords', () => {
  const menuW = 184;
  const menuH = 120;

  it('opens below the trigger and clamps inside the viewport', () => {
    const trigger = {
      top: 40,
      bottom: 84,
      left: 300,
      right: 344,
      width: 44,
      height: 44,
    } as DOMRect;

    const coords = computeMenuCoords(trigger, menuW, menuH, {
      alignEnd: false,
      preferRight: false,
    });

    expect(coords.top).toBe(trigger.bottom + 6);
    expect(coords.left).toBeGreaterThanOrEqual(8);
    expect(coords.left + menuW).toBeLessThanOrEqual(window.innerWidth - 8);
  });

  it('aligns to the right edge when placement is end', () => {
    const trigger = {
      top: 10,
      bottom: 54,
      left: 220,
      right: 264,
      width: 44,
      height: 44,
    } as DOMRect;

    const coords = computeMenuCoords(trigger, menuW, menuH, {
      alignEnd: true,
      preferRight: false,
    });

    expect(coords.left).toBe(trigger.right - menuW);
  });

  it('prefers opening to the right of the trigger for a narrow sidebar', () => {
    const trigger = {
      top: 200,
      bottom: 244,
      left: 14,
      right: 58,
      width: 44,
      height: 44,
    } as DOMRect;

    const coords = computeMenuCoords(trigger, menuW, menuH, {
      alignEnd: false,
      preferRight: true,
    });

    expect(coords.left).toBe(trigger.right + 6);
  });
});
