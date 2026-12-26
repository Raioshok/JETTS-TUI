/**
 * E2E: a Bot made for an account works in its own browser, the page shows live
 * on the Bots page, and pressing the site's Post button waits for the user.
 *
 * The "site" is a page on localhost; the Bot's browser is a real headless Chrome.
 *
 * Prerequisite: `npm run build` must have been run so dist/ exists.
 */

import http from 'node:http'
import type { AddressInfo } from 'node:net'

import { type MockBackendFixture, setupMockBackend, waitForAppReady } from './fixtures'
import { BOT_BROWSE_DONE, BOT_BROWSE_TRIGGER } from './mock-server'
import { expect, test } from './test'

let fixture: MockBackendFixture | null = null
let posted = 0

const site = http.createServer((req, res) => {
  if (req.url === '/posted') {
    posted += 1
  }

  res.setHeader('Content-Type', 'text/html')
  res.end(
    `<title>Studio</title><body style="font:20px sans-serif;padding:40px"><h1>My channel</h1>
     <p>A draft is ready.</p><button onclick="fetch('/posted')">Post</button>`
  )
})

test.beforeAll(async () => {
  await new Promise<void>(resolve => site.listen(0, '127.0.0.1', resolve))
  fixture = await setupMockBackend({ extraConfig: 'browser:\n  allow_private_urls: true' })
  await waitForAppReady(fixture, 120_000)
})

test.afterAll(async () => {
  await fixture?.cleanup()
  fixture = null
  site.close()
})

test('a YouTube Bot browses in view and asks before it posts', async () => {
  const page = fixture!.page
  await page.getByRole('button', { name: 'Bots', exact: true }).click()
  await page.getByRole('button', { name: /^YouTube manager/ }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'YouTube', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.screenshot({ path: test.info().outputPath('create.png') })
  await dialog.getByRole('button', { name: 'Create Bot' }).click()

  // It opens on its accounts, signed in nowhere yet.
  await expect(page.getByRole('button', { name: 'Sign in YouTube' })).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Add accounts' }).click()
  await page.getByRole('textbox', { name: 'Another website' }).fill('https://www.news.example.com/feed')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Sign in news.example.com' })).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('accounts.png') })

  const task = page.getByRole('textbox', { name: /^Give YouTube manager a task/ })
  await page.getByRole('button', { name: 'Answer new comments' }).click()
  await expect(task).toHaveValue(/comments on my YouTube channel/)

  await task.fill(`${BOT_BROWSE_TRIGGER} http://127.0.0.1:${(site.address() as AddressInfo).port}/`)
  await page.getByRole('button', { name: 'Send to Bot' }).click()

  await expect(page.getByRole('button', { name: 'Take over' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Needs you').first()).toBeVisible({ timeout: 30_000 })
  await page.screenshot({ path: test.info().outputPath('live.png') })
  expect(posted).toBe(0)

  await page.getByRole('button', { name: 'Open chat' }).first().click()
  await expect(page.getByText(/wants to click “Post” on 127\.0\.0\.1/).first()).toBeVisible({ timeout: 30_000 })
  await page.screenshot({ path: test.info().outputPath('approval.png') })
  await page.getByRole('button', { name: /^Reject/ }).click()
  await expect(page.getByText(BOT_BROWSE_DONE).last()).toBeVisible({ timeout: 30_000 })
  expect(posted).toBe(0)
})
