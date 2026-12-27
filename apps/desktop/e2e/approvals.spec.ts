/**
 * E2E: a command the approval guard flags waits for the user, and both
 * answers reach the agent — allow runs it, deny blocks it and the agent is told.
 *
 * Manual approvals so the decision is the user's (smart mode would ask the
 * mock model to judge).
 *
 * Prerequisite: `npm run build` must have been run so dist/ exists.
 */

import { existsSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

import { type MockBackendFixture, setupMockBackend, waitForAppReady } from './fixtures'
import {
  APPROVAL_COMMAND,
  APPROVAL_DONE,
  APPROVAL_TRIGGER,
  EDIT_CONTENT,
  EDIT_PATH,
  EDIT_TRIGGER,
  MCP_TRIGGER,
  SHELL_WRITE_COMMAND,
  SHELL_WRITE_TRIGGER
} from './mock-server'
import { expect, test } from './test'

let fixture: MockBackendFixture | null = null

test.beforeAll(async () => {
  const probe = JSON.stringify({
    probe: { command: process.execPath, args: [resolve(import.meta.dirname, 'mcp-probe.mjs'), EDIT_PATH] }
  })

  fixture = await setupMockBackend({ extraConfig: `approvals:\n  mode: manual\nmcp_servers: ${probe}` })
  await waitForAppReady(fixture, 120_000)
})

test.afterAll(async () => {
  await fixture?.cleanup()
  fixture = null
})

async function ask(text: string) {
  const page = fixture!.page
  await page.keyboard.press('Control+n')
  const composer = page.locator('[contenteditable="true"]:visible').last()
  await composer.click()
  await composer.type(text, { delay: 5 })
  await page.keyboard.press('Enter')
}

test('allowing a flagged command runs it and the turn finishes', async () => {
  const page = fixture!.page
  await ask(`${APPROVAL_TRIGGER} allow`)

  const card = page.getByText(APPROVAL_COMMAND).last()
  await expect(card).toBeVisible({ timeout: 30_000 })
  // The turn is waiting on the user, not finished.
  await expect(page.getByText(APPROVAL_DONE)).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath('approval-card.png') })

  await page.getByRole('button', { name: /^Run / }).click()
  await expect(page.getByText(APPROVAL_DONE).last()).toBeVisible({ timeout: 30_000 })
})

test('denying a flagged command blocks it and tells the agent', async () => {
  const page = fixture!.page
  await ask(`${APPROVAL_TRIGGER} deny`)

  await expect(page.getByText(APPROVAL_COMMAND).last()).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: /^Reject / }).click()

  await expect(page.getByText(APPROVAL_DONE).last()).toBeVisible({ timeout: 30_000 })
})

test('Ask mode shows the edit first, and Accept edits stops asking', async () => {
  const page = fixture!.page

  const pick = async (from: RegExp, to: RegExp, chosen: RegExp) => {
    await page.getByRole('button', { name: from }).last().click()
    await page.screenshot({ path: test.info().outputPath(`mode-menu-${to.source.replace(/\W/g, '')}.png`) })
    await page.getByRole('menuitemradio', { name: to }).click()
    await expect(page.getByRole('button', { name: chosen }).last()).toBeVisible()
  }

  rmSync(EDIT_PATH, { force: true })

  try {
    await page.keyboard.press('Control+n')
    await pick(/^Mode: Accept edits/, /^Ask/, /^Mode: Ask/)

    const composer = page.locator('[contenteditable="true"]:visible').last()
    await composer.click()
    await composer.type(EDIT_TRIGGER, { delay: 5 })
    await page.keyboard.press('Enter')

    const allow = page.getByRole('button', { name: /^Allow / })
    await expect(allow).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText(EDIT_CONTENT).last()).toBeVisible()
    await expect(page.getByText(`Write the whole file ${EDIT_PATH}`)).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('edit-approval.png') })
    expect(existsSync(EDIT_PATH)).toBe(false)

    await page.getByRole('button', { name: /^Reject / }).click()
    await expect(page.getByText(APPROVAL_DONE).last()).toBeVisible({ timeout: 30_000 })
    expect(existsSync(EDIT_PATH)).toBe(false)

    await pick(/^Mode: Ask/, /^Accept edits/, /^Mode: Accept edits/)
    await composer.click()
    await composer.type(`${EDIT_TRIGGER} again`, { delay: 5 })
    await page.keyboard.press('Enter')
    await expect.poll(() => existsSync(EDIT_PATH), { timeout: 30_000 }).toBe(true)
    await expect(allow).toHaveCount(0)
  } finally {
    rmSync(EDIT_PATH, { force: true })
  }
})

test('Ask mode asks before an ordinary shell command that writes a file', async () => {
  const page = fixture!.page
  rmSync(EDIT_PATH, { force: true })

  try {
    await page.keyboard.press('Control+n')
    await page.getByRole('button', { name: /^Mode: / }).last().click()
    await page.getByRole('menuitemradio', { name: /^Ask/ }).click()

    const composer = page.locator('[contenteditable="true"]:visible').last()
    await composer.click()
    await composer.type(SHELL_WRITE_TRIGGER, { delay: 5 })
    await page.keyboard.press('Enter')

    const run = page.getByRole('button', { name: /^Run / })
    await expect(run).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText(SHELL_WRITE_COMMAND).last()).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('shell-write.png') })
    expect(existsSync(EDIT_PATH)).toBe(false)

    await run.click()
    await expect.poll(() => existsSync(EDIT_PATH), { timeout: 30_000 }).toBe(true)
  } finally {
    rmSync(EDIT_PATH, { force: true })
  }
})

test('Ask mode asks before a connected tool acts', async () => {
  const page = fixture!.page
  rmSync(EDIT_PATH, { force: true })

  try {
    await page.keyboard.press('Control+n')
    await page.getByRole('button', { name: /^Mode: / }).last().click()
    await page.getByRole('menuitemradio', { name: /^Ask/ }).click()

    const composer = page.locator('[contenteditable="true"]:visible').last()
    await composer.click()
    await composer.type(MCP_TRIGGER, { delay: 5 })
    await page.keyboard.press('Enter')

    const run = page.getByRole('button', { name: /^Run / })
    await expect(run).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText(/connected server probe/).last()).toBeVisible()
    await expect(page.getByText(/"note": "from the probe"/).last()).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('connected-tool.png') })
    expect(existsSync(EDIT_PATH)).toBe(false)

    await run.click()
    await expect.poll(() => existsSync(EDIT_PATH), { timeout: 30_000 }).toBe(true)
  } finally {
    rmSync(EDIT_PATH, { force: true })
  }
})
