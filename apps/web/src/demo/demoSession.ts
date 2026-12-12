const SESSION_KEY = 'cryptoarm-demo-session-user-id';

/** In-memory fallback for MSW node tests (no sessionStorage). */
let memoryUserId: string | null = null;

export function readDemoSessionUserId(): string | null {
  if (typeof sessionStorage !== 'undefined') {
    return sessionStorage.getItem(SESSION_KEY);
  }
  return memoryUserId;
}

export function writeDemoSessionUserId(userId: string | null): void {
  if (typeof sessionStorage !== 'undefined') {
    if (userId) {
      sessionStorage.setItem(SESSION_KEY, userId);
    } else {
      sessionStorage.removeItem(SESSION_KEY);
    }
    return;
  }
  memoryUserId = userId;
}
