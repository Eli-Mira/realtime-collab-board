import { expect, openBoard, test, USERS } from './fixtures'

test.describe('keyboard reordering', () => {
  test('moves a card down within its column without dragging', async ({ page }) => {
    await openBoard(page, USERS.bob) // editor

    const column = page.getByTestId('column').first()
    const cards = column.getByTestId('card')
    const titles = column.getByTestId('card-title')
    const before = (await titles.allTextContents()).map((title) => title.trim())
    expect(before.length).toBeGreaterThanOrEqual(2)

    await cards.first().getByRole('button', { name: /move card .* down/i }).click()

    // The optimistic reorder is persisted once the queue drains.
    await expect(page.getByTestId('pending-pill')).toHaveCount(0, { timeout: 20_000 })
    await expect(titles.first()).toHaveText(before[1] ?? '')
    await expect(titles.nth(1)).toHaveText(before[0] ?? '')
  })
})
