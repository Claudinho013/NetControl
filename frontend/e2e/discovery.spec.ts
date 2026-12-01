import { expect, test, type Page } from '@playwright/test'

async function setup(page: Page, role = 'administrator', navigate = true) {
  const scan = {
    id: 1,
    network: '127.0.0.1/32',
    status: 'completed',
    total: 1,
    completed: 1,
    created_at: '2026-11-30T16:00:00Z',
    results: [
      {
        ip: '127.0.0.1',
        status: 'responded',
        hostname: 'localhost',
        registered: false,
      },
    ],
  }
  let authenticated = true
  let polls = 0
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== 'http://127.0.0.1:5174') return route.abort()
    const path = url.pathname
    if (path === '/health')
      return route.fulfill({ json: { status: 'healthy', service: 'test' } })
    if (path === '/api/v1/auth/logout') {
      authenticated = false
      return route.fulfill({ status: 204 })
    }
    if (path === '/api/v1/auth/me' && !authenticated)
      return route.fulfill({ status: 401, json: {} })
    if (path === '/api/v1/auth/me')
      return route.fulfill({ json: { username: 'test-user', role } })
    if (path === '/api/v1/discovery') {
      if (route.request().method() === 'POST') {
        scan.status = 'running'
        scan.total = 2
        scan.completed = 0
        return route.fulfill({ status: 202, json: scan })
      }
      if (scan.status === 'running' && ++polls > 1) scan.completed = 1
      return route.fulfill({ json: [scan] })
    }
    if (path === '/api/v1/discovery/1/cancel') {
      scan.status = 'cancelled'
      return route.fulfill({ json: scan })
    }
    if (path === '/api/v1/discovery/1/import') {
      scan.results[0].registered = true
      return route.fulfill({ status: 201, json: { imported: 1, skipped: 0 } })
    }
    if (path.startsWith('/api/'))
      return route.fulfill({
        status: 501,
        json: { detail: 'Unmocked endpoint' },
      })
    return route.continue()
  })
  if (!navigate) return
  await page.goto('/discovery')
  await expect(
    page.getByRole('heading', { name: 'Network Discovery' }),
  ).toBeVisible()
  await expect(page.getByText('localhost', { exact: true })).toBeVisible()
}

test('discovery start and cancel', async ({ page }) => {
  await setup(page)
  await page.getByRole('button', { name: 'Start discovery' }).click()
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '50')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Cancel scan' }).click()
  await expect(page.getByText('cancelled · 1/2')).toBeVisible()
})

test('discovery import', async ({ page }) => {
  await setup(page, 'operator')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Import all new (1)' }).click()
  await expect(page.getByText('Registered', { exact: true })).toBeVisible()
  await expect(
    page.getByRole('status').filter({ hasText: 'Import completed' }),
  ).toBeVisible()
})

test('discovery viewer and mobile', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await setup(page, 'viewer')
  await expect(page.getByText('Read-only access')).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Start discovery' }),
  ).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Import/ })).toHaveCount(0)
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy()
  await page.screenshot({
    path: testInfo.outputPath('discovery-mobile.png'),
    fullPage: true,
  })
})

test('discovery desktop layout', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await setup(page)
  await expect(page.getByLabel('Network CIDR')).toBeVisible()
  await expect(
    page.getByRole('progressbar', { name: 'Scan progress' }),
  ).toBeVisible()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy()
  await page.screenshot({
    path: testInfo.outputPath('discovery-desktop.png'),
    fullPage: true,
  })
})

test('operator imports one host and filters observations', async ({ page }) => {
  await setup(page, 'operator')
  await page.getByLabel('Show hosts').selectOption('new')
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(page.getByText('No matching observations.')).toBeVisible()
  await page.getByLabel('Show hosts').selectOption('registered')
  await expect(page.getByText('localhost', { exact: true })).toBeVisible()
})

test('history loading, empty and failure states', async ({ page }) => {
  await setup(page, 'viewer', false)
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/discovery', async (route) => {
    await pending
    await route.fulfill({ json: [] })
  })
  await page.goto('/discovery')
  await expect(page.getByText('Loading scan history…')).toBeVisible()
  release()
  await expect(page.getByText('No scans recorded.')).toBeVisible()
  await page.route('**/api/v1/discovery', (route) =>
    route.fulfill({ status: 403, json: {} }),
  )
  await page.reload()
  await expect(page.getByRole('alert')).toContainText(
    'Unable to load scan history',
  )
})

test('account menu navigation, dismissal and sign out', async ({ page }) => {
  await setup(page, 'operator')
  const trigger = page.getByRole('button', { name: /Account menu/ })
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitem', { name: 'Account' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await trigger.click()
  await page.getByRole('heading', { name: 'Network Discovery' }).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await trigger.click()
  await page.getByRole('menuitem', { name: 'Account' }).click()
  await expect(
    page.getByRole('heading', { name: 'Account settings' }),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Discovery', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Network Discovery' }),
  ).toBeVisible()
  await trigger.click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(
    page.getByRole('heading', { name: 'Welcome back' }),
  ).toBeVisible()
})

for (const width of [375, 390, 768, 1024, 1440, 1920]) {
  test('layout at ' + width, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width <= 390 ? 844 : 1000 })
    await setup(page)
    const trigger = page.getByRole('button', { name: /Account menu/ })
    const box = (await trigger.boundingBox())!
    const main = (await page.locator('main').boundingBox())!
    expect(box.y + box.height).toBeLessThanOrEqual(main.y)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width)
    for (const cell of await page.locator('.discovery-table td').all()) {
      const bounds = (await cell.boundingBox())!
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width)
    }
    await page.screenshot({
      path: testInfo.outputPath('discovery-' + width + '.png'),
      fullPage: true,
    })
    await trigger.click()
    await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeVisible()
    await page.screenshot({
      path: testInfo.outputPath('header-' + width + '.png'),
      clip: { x: 0, y: 0, width, height: 300 },
    })
  })
}
