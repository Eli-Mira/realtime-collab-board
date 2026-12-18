import { expect, openBoard, test, USERS } from './fixtures'

test.describe('viewer role', () => {
  test('can read the board but gets no write affordances', async ({ page }) => {
    await openBoard(page, USERS.carol)

    await expect(page.getByTestId('role-badge')).toHaveText('viewer')

    // No composer, no add-column, no per-card actions.
    await expect(page.getByPlaceholder('Add a card')).toHaveCount(0)
    await expect(page.getByRole('button', { name: '+ New column' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Delete card/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Move card/ })).toHaveCount(0)

    const card = page.getByTestId('card').first()
    await expect(card).toHaveAttribute('draggable', 'false')
    await expect(card.getByRole('button')).toHaveCount(0)
    await expect(page.getByText('Read-only - viewer role').first()).toBeVisible()
  })

  test('server rejects a viewer write even when the UI is bypassed', async ({ page }) => {
    await openBoard(page, USERS.carol)
    const card = page.getByTestId('card').first()
    const cardId = await card.getAttribute('data-card-id')
    expect(cardId).toBeTruthy()

    const status = await page.evaluate(
      async ({ id, userId }) => {
        const response = await fetch(`http://localhost:4000/api/cards/${id}`, {
          method: 'PATCH',
          headers: { 'x-user-id': userId, 'content-type': 'application/json' },
          body: JSON.stringify({ title: 'bypass attempt', expectedVersion: 1 }),
        })
        return response.status
      },
      { id: cardId!, userId: USERS.carol },
    )
    expect(status).toBe(403)
  })
})
