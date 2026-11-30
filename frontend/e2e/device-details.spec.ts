import { expect, test, type Page } from '@playwright/test'

const id = '00000000-0000-4000-8000-000000000001'
const base = '/api/v1/devices'
const detail = `${base}/${id}`
const stamp = '2026-11-30T16:00:00Z'
const name = 'E2E Test Server'

async function mockApi(page: Page, enabled = true, role = 'administrator') {
  const state = { count: 21, failed: false, missing: false, reads: 0 }
  const device = {
    id,
    name,
    ip_address: '127.0.0.1',
    device_type: 'server',
    monitoring_enabled: enabled,
    hostname: 'localhost',
    mac_address: null,
    manufacturer: null,
    model: null,
    location: null,
    description: null,
    status: 'online',
    last_seen_at: stamp,
    created_at: stamp,
    updated_at: stamp,
  }
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname
    if (url.origin !== 'http://127.0.0.1:5174') return route.abort()
    if (!path.startsWith('/api/') && path !== '/health') return route.continue()
    const reply = (json: unknown, status = 200) =>
      route.fulfill({ json, status })
    if (path === '/health') return reply({ status: 'healthy', service: 'test' })
    if (path === '/api/v1/auth/me')
      return reply({ username: 'test-admin', role })
    if (state.failed) return reply({ detail: 'Unavailable' }, 503)
    if (path === base && route.request().method() === 'GET') {
      return reply({ items: [device], total: 1, offset: 0, limit: 20 })
    }
    if (path === detail) {
      state.reads++
      return state.missing ? reply({ detail: 'Not found' }, 404) : reply(device)
    }
    if (path === `${detail}/check` && route.request().method() === 'POST') {
      state.count++
      return reply({ status: 'online' }, 201)
    }
    if (path === `${detail}/checks`) {
      const offset = Number(url.searchParams.get('offset') ?? 0)
      const items = Array.from(
        { length: Math.min(20, Math.max(0, state.count - offset)) },
        (_, i) => ({
          id: `check-${offset + i}`,
          device_id: id,
          checked_at: stamp,
          status: 'online',
          latency_avg_ms: '0.080',
          packet_loss: '0.000',
          packets_sent: 4,
          packets_received: 4,
          error_message: null,
        }),
      )
      return reply({ items, total: state.count, offset, limit: 20 })
    }
    const period = url.searchParams.get('period') ?? '24h'
    const checks =
      period === '1h'
        ? 1
        : period === '24h'
          ? state.count - 18
          : period === '7d'
            ? state.count - 1
            : state.count
    const history = {
      checks,
      online: checks,
      offline: 0,
      unknown: 0,
      availability_pct: 100,
      latency_avg_ms: 0.08,
      packet_loss_pct: 0,
    }
    const window = {
      period,
      start: '2026-11-30T15:00:00Z',
      end: '2026-11-30T17:00:00Z',
    }
    if (path === `${detail}/statistics`)
      return reply({ device_id: id, window, history })
    if (path === `${detail}/statistics/timeseries`)
      return reply({
        window,
        interval: url.searchParams.get('interval'),
        points: [{ timestamp: stamp, ...history }],
      })
    return reply({ detail: 'Unmocked endpoint' }, 501)
  })
  return state
}

async function openDetails(page: Page) {
  await page.goto(`/devices/${id}`)
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
  await expect(page.getByRole('table', { name: 'Check history' })).toBeVisible()
}

test('navigation from device list', async ({ page }) => {
  await mockApi(page)
  await page.goto('/devices')
  await page.getByRole('link', { name }).click()
  await expect(page).toHaveURL(new RegExp(`/devices/${id}$`))
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
})

test('periods and chart selectors', async ({ page }) => {
  await mockApi(page)
  await openDetails(page)
  const total = page
    .locator('.detail-metrics .metric')
    .filter({
      has: page.getByText('Total checks', { exact: true }),
    })
    .locator('dd')
  await expect(total).toHaveText('3')
  for (const [period, count] of [
    ['1h', '1'],
    ['7d', '20'],
    ['30d', '21'],
    ['24h', '3'],
  ]) {
    const button = page.getByRole('button', { name: period, exact: true })
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(total).toHaveText(count)
  }
  for (const metric of ['Availability', 'Packet loss', 'Latency']) {
    const button = page
      .getByRole('group', { name: 'Historical metric' })
      .getByRole('button', { name: metric, exact: true })
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
  }
})

test('history pagination', async ({ page }) => {
  await mockApi(page)
  await openDetails(page)
  const table = page.getByRole('table', { name: 'Check history' })
  await expect(table.locator('tbody tr')).toHaveCount(20)
  await page.getByRole('button', { name: 'Next page' }).click()
  await expect(table.locator('tbody tr')).toHaveCount(1)
  await expect(page.getByText('Page 2 of 2')).toBeVisible()
  await page.getByRole('button', { name: 'Previous page' }).click()
  await expect(table.locator('tbody tr')).toHaveCount(20)
})

test('manual check and refresh', async ({ page }) => {
  const state = await mockApi(page)
  await openDetails(page)
  await page.getByRole('button', { name: 'Run check' }).click()
  await expect(page.getByText('Check completed: online.')).toBeVisible()
  expect(state.count).toBe(22)
  const reads = state.reads
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await expect.poll(() => state.reads).toBeGreaterThan(reads)
})

test('API failure and recovery', async ({ page }) => {
  const state = await mockApi(page)
  await openDetails(page)
  state.failed = true
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await expect(
    page.getByText('Some data is unavailable or stale.', { exact: false }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Run check' })).toBeDisabled()
  state.failed = false
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Run check' })).toBeEnabled()
})

test('missing device', async ({ page }) => {
  const state = await mockApi(page)
  state.missing = true
  await page.goto(`/devices/${id}`)
  await expect(
    page.getByText('Device not found. It may have been deleted.'),
  ).toBeVisible()
})

test('disabled monitoring', async ({ page }) => {
  await mockApi(page, false)
  await openDetails(page)
  await expect(page.getByRole('button', { name: 'Run check' })).toBeDisabled()
})

test('mobile layout', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await mockApi(page)
  await openDetails(page)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375)
})

for (const role of ['viewer', 'operator']) {
  test(`${role} controls match permissions`, async ({ page }) => {
    await mockApi(page, true, role)
    await page.goto('/devices')
    await expect(page.getByRole('link', { name })).toBeVisible()
    await expect(
      page.getByRole('button', { name: `Delete ${name}` }),
    ).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Add device' })).toHaveCount(
      role === 'viewer' ? 0 : 1,
    )
    await page.getByRole('link', { name }).click()
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Run check' })).toHaveCount(
      role === 'viewer' ? 0 : 1,
    )
  })
}
