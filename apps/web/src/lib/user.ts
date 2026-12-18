import { DEMO_USER_IDS } from '@collab/shared'

const STORAGE_KEY = 'collab.userId'

/**
 * Demo identity switcher. The API trusts an `x-user-id` header, so the web app
 * simply keeps the chosen demo user in localStorage. Real auth would replace
 * this module with a session provider; nothing else would change.
 */
export function getStoredUserId(): string {
  if (typeof window === 'undefined') return DEMO_USER_IDS.alice
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? DEMO_USER_IDS.alice
  } catch {
    return DEMO_USER_IDS.alice
  }
}

export function storeUserId(userId: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, userId)
  } catch {
    // Storage can be unavailable (private mode); identity simply isn't persisted.
  }
}
