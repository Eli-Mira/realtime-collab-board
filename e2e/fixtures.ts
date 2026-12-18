import { expect, test as base, type Page } from '@playwright/test'
import { DEMO_USER_IDS, DEMO_WORKSPACE_ID } from '@collab/shared'

export const USERS = DEMO_USER_IDS
export const WORKSPACE_ID = DEMO_WORKSPACE_ID

/**
 * Every demo user is seeded in the in-memory repository the E2E web server
 * boots with. The app reads the identity from localStorage, so each browser
 * context gets its own user before the first page load.
 */
export async function openBoard(page: Page, userId: string, workspaceId = WORKSPACE_ID): Promise<void> {
  await page.addInitScript(
    ([key, value]) => window.localStorage.setItem(key, value),
    ['collab.userId', userId] as const,
  )
  await page.goto(`/board/${workspaceId}`)
  await expect(page.getByTestId('board')).toBeVisible()
  await expect(page.getByTestId('role-badge')).toBeVisible()
}

/** The first card in the first column, by test id. */
export function firstCard(page: Page) {
  return page.getByTestId('card').first()
}

export const test = base
export { expect }
