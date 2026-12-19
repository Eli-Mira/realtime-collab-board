import { expect, openBoard, test, USERS } from './fixtures'

test.describe('offline reconciliation', () => {
  test('offline edit queues, then converges after reconnect', async ({ browser }) => {
    const contextA = await browser.newContext()
    const contextB = await browser.newContext()
    const pageA = await contextA.newPage()
    const pageB = await contextB.newPage()

    await openBoard(pageA, USERS.alice)
    await openBoard(pageB, USERS.bob)
    await expect(pageA.getByTestId('connection-status')).toHaveAttribute('data-mode', 'live')
    await expect(pageB.getByTestId('connection-status')).toHaveAttribute('data-mode', 'live')

    const cardA = pageA.getByTestId('card').first()
    const cardId = await cardA.getAttribute('data-card-id')
    expect(cardId).toBeTruthy()
    const cardB = pageB.locator(`[data-card-id="${cardId}"]`)
    const originalTitle = (await cardA.getByTestId('card-title').innerText()).trim()
    const offlineTitle = `offline edit ${Date.now()}`

    // --- Client B goes offline -------------------------------------------
    await contextB.setOffline(true)

    await cardB.getByTestId('card-title').click()
    const input = cardB.getByRole('textbox', { name: 'Card title' })
    await input.fill(offlineTitle)
    await input.press('Enter')

    // The edit applied locally immediately, with a queued indicator.
    await expect(cardB).toContainText(offlineTitle)
    await expect(pageB.getByTestId('pending-pill')).toBeVisible()

    // Client A has not seen it (B cannot reach the server).
    await expect(cardA).toContainText(originalTitle)

    // --- Client B reconnects --------------------------------------------
    await contextB.setOffline(false)

    // Convergence: A receives the edit, B drains its queue, versions match.
    await expect(cardA).toContainText(offlineTitle, { timeout: 20_000 })
    await expect(pageB.getByTestId('pending-pill')).toHaveCount(0, { timeout: 20_000 })
    await expect(cardB).toContainText(offlineTitle)

    const versionA = await pageA
      .locator(`[data-card-id="${cardId}"]`)
      .getAttribute('data-card-version')
    const versionB = await cardB.getAttribute('data-card-version')
    expect(versionA).toBe(versionB)
    expect(Number(versionA)).toBeGreaterThan(1)

    await contextA.close()
    await contextB.close()
  })

  test('replays multiple queued edits in order', async ({ browser }) => {
    const context = await browser.newContext()
    const page = await context.newPage()
    await openBoard(page, USERS.bob)

    const card = page.getByTestId('card').first()
    const cardId = await card.getAttribute('data-card-id')
    expect(cardId).toBeTruthy()
    // Read the version first: the seeded card is shared with the other tests in
    // this file, so a hardcoded baseline would make this test order-dependent.
    const startVersion = Number(await card.getAttribute('data-card-version'))

    await context.setOffline(true)

    const edit = async (title: string): Promise<void> => {
      await card.getByTestId('card-title').click()
      const input = card.getByRole('textbox', { name: 'Card title' })
      await input.fill(title)
      await input.press('Enter')
    }
    const first = `queued one ${Date.now()}`
    const second = `queued two ${Date.now()}`

    await edit(first)
    await expect(card).toContainText(first)
    await edit(second)
    await expect(card).toContainText(second)
    await expect(page.getByTestId('pending-pill')).toContainText('2')

    await context.setOffline(false)

    // Both patches replay in order; the final title is the later one and the
    // version advanced exactly twice, whatever version the shared card was at.
    await expect(page.getByTestId('pending-pill')).toHaveCount(0, { timeout: 20_000 })
    await expect(card).toContainText(second)
    const version = Number(await card.getAttribute('data-card-version'))
    expect(version).toBe(startVersion + 2)
    await context.close()
  })
})
