const VIEWPORT_MARGIN = 8;
const GAP = 6;

export interface MenuPositionOptions {
  alignEnd: boolean;
  preferRight: boolean;
}

export interface MenuCoords {
  top: number;
  left: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function computeMenuCoords(
  trigger: DOMRect,
  menuWidth: number,
  menuHeight: number,
  { alignEnd, preferRight }: MenuPositionOptions,
): MenuCoords {
  const maxLeft = window.innerWidth - menuWidth - VIEWPORT_MARGIN;
  const maxTop = window.innerHeight - menuHeight - VIEWPORT_MARGIN;

  let left: number;
  let top: number;

  if (preferRight) {
    left = trigger.right + GAP;
    top = trigger.top;
    if (left + menuWidth > window.innerWidth - VIEWPORT_MARGIN) {
      left = trigger.left - menuWidth - GAP;
    }
  } else {
    left = alignEnd ? trigger.right - menuWidth : trigger.left;
    top = trigger.bottom + GAP;
    if (top + menuHeight > window.innerHeight - VIEWPORT_MARGIN) {
      const above = trigger.top - menuHeight - GAP;
      if (above >= VIEWPORT_MARGIN) {
        top = above;
      }
    }
  }

  return {
    left: clamp(left, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, maxLeft)),
    top: clamp(top, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, maxTop)),
  };
}
