import { useCallback, useEffect, useState } from 'react';

const SIDEBAR_COLLAPSED_KEY = 'sidebarCollapsed';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function useSidebarCollapsed(desktop: boolean) {
  const [collapsed, setCollapsedState] = useState(() => (desktop ? readCollapsed() : false));

  useEffect(() => {
    if (!desktop) {
      setCollapsedState(false);
      return;
    }
    setCollapsedState(readCollapsed());
  }, [desktop]);

  const setCollapsed = useCallback((next: boolean | ((current: boolean) => boolean)) => {
    setCollapsedState((current) => {
      const value = typeof next === 'function' ? next(current) : next;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, value ? '1' : '0');
      } catch {
        /* private mode */
      }
      return value;
    });
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((current) => !current);
  }, [setCollapsed]);

  return { collapsed, setCollapsed, toggleCollapsed };
}
