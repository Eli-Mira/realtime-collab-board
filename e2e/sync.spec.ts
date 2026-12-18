import { expect, openBoard, test, USERS } from './fixtures'

test.describe('live sync', () => {
  test('an edit reaches the other client in under 200ms', async ({ browser }) => {
    const contextA = await browser.newContext()
    const contextB = await browser.newContext()
    const pageA = await contextA.newPage()
    const pageB = await contextB.newPage()

    await openBoard(pageA, USERS.bob) // editor
    await openBoard(pageB, USERS.alice) // owner, receives broadcast

    await expect(pageA.getByTestId('connection-status')).toHaveAttribute('data-mode', 'live')
    await expect(pageB.getByTestId('connection-status')).toHaveAttribute('data-mode', 'live')

    const cardA = pageA.getByTestId('card').first()
    const cardId = await cardA.getAttribute('data-card-id')
    expect(cardId).toBeTruthy()
    const cardB = pageB.locator(`[data-card-id="${cardId}"]`)

    const edit = async (card: typeof cardA, title: string): Promise<void> => {
      await card.getByTestId('card-title').click()
      const input = card.getByRole('textbox', { name: 'Card title' })
      await input.fill(title)
      await input.press('Enter')
    }

    // Warm-up edit so the first Turbopack/API compile is not part of the measurement.
    await edit(cardA, `warm up ${Date.now()}`)
    await expect(cardB).toContainText('warm up')

    // Arm the timestamp listener in B *after* the warm-up event arrived.
    await pageB.evaluate(() => {
      const target = window as unknown as { __syncMark: number | null }
      target.__syncMark = null
      window.addEventListener('collab:ws-event', () => {
        if (target.__syncMark === null) target.__syncMark = Date.now()
      })
    })

    const title = `measured edit ${Date.now()}`
    await cardA.getByTestId('card-title').click()
    const measuredInput = cardA.getByRole('textbox', { name: 'Card title' })
    await measuredInput.fill(title)
    // Timestamp immediately before the write leaves the browser.
    const sentAt = Date.now()
    await measuredInput.press('Enter')

    await pageB.waitForFunction(
      () => (window as unknown as { __syncMark: number | null }).__syncMark !== null,
      undefined,
      { timeout: 5000 },
    )
    const receivedAt = await pageB.evaluate(
      () => (window as unknown as { __syncMark: number }).__syncMark,
    )
    const elapsed = receivedAt - sentAt
    console.log(`live sync latency: ${elapsed}ms`)

    await expect(cardB).toContainText(title)
    expect(elapsed).toBeGreaterThanOrEqual(0)
    expect(elapsed).toBeLessThan(200)

    await contextA.close()
    await contextB.close()
  })
})
