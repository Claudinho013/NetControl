import { expect, test, type Page } from '@playwright/test'
import type { Graph, LinkInput } from '../src/features/topology/data'

function fixture(size = 5): Graph {
  const names = [
    'Core switch',
    'Edge firewall',
    'Compute server',
    'Lab workstation',
    'Office printer',
  ]
  const types = [
    'switch',
    'firewall',
    'server',
    'workstation',
    'printer',
  ] as const
  const devices = Array.from({ length: size }, (_, i) => ({
    id: 'device-' + i,
    name: names[i] ?? 'Device ' + i,
    device_type: types[i % 5],
    ip_address: (i < 250 ? '192.0.2.' : '198.51.100.') + ((i % 250) + 1),
    hostname: null,
    mac_address: null,
    model: null,
    manufacturer: null,
    location: i === 0 ? 'Rack A' : null,
    description: null,
    status:
      i === 1
        ? ('offline' as const)
        : i === 4
          ? ('unknown' as const)
          : ('online' as const),
    monitoring_enabled: i !== 4,
    position: null,
    latency_avg_ms: null,
    last_seen_at: null,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
  }))
  const connections = devices.slice(1, size > 5 ? size : 4).map((d, i) => ({
    id: 'link-' + i,
    source: devices[size > 5 ? i : 0].id,
    target: d.id,
    kind: 'ethernet' as const,
    description: '',
    source_interface: '',
    target_interface: '',
    origin: 'manual',
    created_at: devices[0].created_at,
    updated_at: devices[0].created_at,
  }))
  return { devices, connections }
}
async function mock(page: Page, graph = fixture(), role = 'administrator') {
  const state = { writes: 0, fail: false, failSave: false, reads: 0 }
  await page.route('**/health', (r) =>
    r.fulfill({ json: { status: 'healthy', service: 'test' } }),
  )
  await page.route('**/api/**', (r) => {
    const url = new URL(r.request().url()),
      path = url.pathname.replace('/api/v1/topology', ''),
      method = r.request().method()
    if (url.pathname.endsWith('/auth/me'))
      return r.fulfill({ json: { username: 'map-user', role } })
    if (path === '') {
      state.reads++
      return r.fulfill({ status: state.fail ? 503 : 200, json: graph })
    }
    if (path === '/positions') {
      state.writes++
      if (state.failSave) return r.fulfill({ status: 503, json: {} })
      const points = r.request().postDataJSON() as {
        device_id: string
        x: number
        y: number
      }[]
      for (const p of points)
        graph.devices.find((d) => d.id === p.device_id)!.position = {
          x: p.x,
          y: p.y,
        }
      return r.fulfill({ status: 204 })
    }
    if (path === '/layout/reset') {
      for (const d of graph.devices) d.position = null
      return r.fulfill({ status: 204 })
    }
    if (path.startsWith('/connections')) {
      const id = path.split('/')[2]
      if (method === 'DELETE')
        graph.connections = graph.connections.filter((l) => l.id !== id)
      else {
        const data = r.request().postDataJSON() as LinkInput
        if (id)
          Object.assign(
            graph.connections.find((l) => l.id === id)!,
            data,
          )
        else
          graph.connections.push({
            ...data,
            id: 'new',
            origin: 'manual',
            created_at: '2026-12-01T10:00:00Z',
            updated_at: '2026-12-01T10:00:00Z',
          })
      }
      return r.fulfill({ status: method === 'DELETE' ? 204 : 200 })
    }
    return r.fulfill({ status: 404, json: {} })
  })
  return state
}
test('navigation, keyboard inspection, filters and viewer policy', async ({
  page,
}) => {
  await mock(page, fixture(), 'viewer')
  await page.goto('/account')
  await page.getByRole('link', { name: 'Topology', exact: true }).click()
  await expect(page.locator('.map-node')).toHaveCount(5)
  await expect(
    page.getByRole('button', { name: 'New connection' }),
  ).toHaveCount(0)
  await page.getByLabel('Search devices').fill('192.0.2.1')
  await expect(page.locator('.map-node')).toHaveCount(1)
  await page.getByLabel('Search devices').fill('')
  await page.getByRole('button', { name: 'Filters' }).click()
  await page.getByLabel('Location', { exact: true }).selectOption('Rack A')
  await page.getByRole('button', { name: 'List', exact: true }).click()
  const item = page.getByRole('button', { name: /Core switch.*192/ })
  await item.focus()
  await page.keyboard.press('Enter')
  await expect(
    page.getByRole('complementary', { name: 'Details panel' }),
  ).toContainText('Rack A')
  await page.getByRole('button', { name: 'Locate', exact: true }).click()
  await expect(page.locator('.map-node.chosen')).toHaveText(/Core switch/)
})
test('manual link lifecycle from accessible controls', async ({ page }) => {
  const graph = fixture()
  await mock(page, graph)
  await page.goto('/topology')
  await page.getByRole('button', { name: 'New connection' }).click()
  await page.getByLabel('Source device').selectOption('device-1')
  await page.getByLabel('Destination device').selectOption('device-4')
  await page.getByLabel('Description', { exact: true }).fill('Office uplink')
  await page.getByRole('button', { name: 'Save connection' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'List', exact: true }).click()
  await page
    .getByRole('button', { name: /Edge firewall ↔ Office printer/ })
    .click()
  await page.getByRole('button', { name: 'Edit connection' }).click()
  await page.getByLabel('Connection type').selectOption('fiber')
  await page.getByRole('button', { name: 'Save connection' }).click()
  await expect(page.getByLabel('Details panel')).toContainText('fiber')
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(
    page.getByRole('button', { name: /Edge firewall ↔ Office printer/ }),
  ).toHaveCount(0)
})
test('drag persists once, failed save retains draft, zoom and status survive refresh', async ({
  page,
}) => {
  const graph = fixture(2)
  const state = await mock(page, graph)
  await page.goto('/topology')
  const node = page.locator('.react-flow__node').first()
  await node.click()
  const pos = await node.boundingBox()
  state.failSave = true
  const x = pos!.x + pos!.width / 2,
    y = pos!.y + pos!.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 35, y + 40, { steps: 12 })
  await page.mouse.up()
  await expect(page.getByRole('button', { name: 'Retry save' })).toBeVisible()
  expect(state.writes).toBe(1)
  state.failSave = false
  await page.getByRole('button', { name: 'Retry save' }).click()
  await expect.poll(() => graph.devices[0].position).not.toBeNull()
  const style = await node.evaluate((el) => el.style.transform)
  await page.reload()
  await expect(node).toHaveCSS('visibility', 'visible')
  await expect.poll(() => node.evaluate((el) => el.style.transform)).toBe(style)
  await node.click()
  const viewport = page.locator('.react-flow__viewport')
  await page.locator('.react-flow__controls-fitview').click()
  const before = await viewport.getAttribute('style')
  await page.locator('.react-flow__controls-zoomin').click()
  await expect.poll(() => viewport.getAttribute('style')).not.toBe(before)
  const zoom = await viewport.evaluate((el) => el.style.transform)
  graph.devices[0].status = 'offline'
  await expect(node).toContainText('offline', { timeout: 20000 })
  expect(await viewport.evaluate((el) => el.style.transform)).toBe(zoom)
  await expect(page.getByLabel('Details panel')).toContainText('Core switch')
})
test('empty inventory and recoverable read error', async ({ page }) => {
  const state = await mock(page, fixture(0))
  state.fail = true
  await page.goto('/topology')
  await expect(page.getByRole('alert')).toContainText('Unable to load topology')
  state.fail = false
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(
    page.getByRole('heading', { name: 'Inventory is empty' }),
  ).toBeVisible()
})
for (const width of [375, 390, 768, 1024, 1440, 1920]) {
  test('topology views at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 940 })
    await mock(page)
    await page.goto('/topology')
    await expect(page.locator('.map-node')).toHaveCount(5)
    await expect(page.locator('.react-flow__edge')).toHaveCount(3)
    await page.screenshot({
      path: info.outputPath('canvas.png'),
      fullPage: true,
    })
    await page.getByLabel('Locate device').selectOption('device-0')
    await expect(page.getByLabel('Details panel')).toBeVisible()
    await page.screenshot({
      path: info.outputPath('details.png'),
      fullPage: true,
    })
    await page.getByRole('button', { name: 'New connection' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.screenshot({ path: info.outputPath('connection.png') })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width)
  })
}
for (const size of [100, 500]) {
  test('render ' + size + ' inventory devices', async ({ page }) => {
    await mock(page, fixture(size))
    await page.goto('/topology')
    await expect(page.locator('.react-flow__edge')).toHaveCount(size - 1)
    await expect(page.locator('.map-node')).toHaveCount(size)
    const elapsed = await page.evaluate(() => performance.now())
    console.log(
      'Topology Chromium navigation through rendered graph, ' +
        size +
        ' devices: ' +
        Math.round(elapsed) +
        ' ms',
    )
  })
}

test('canvas endpoints open a prefilled manual link and reset restores layout', async ({
  page,
}) => {
  const graph = fixture(2)
  graph.connections = []
  graph.devices[0].position = { x: 80, y: 90 }
  await mock(page, graph, 'operator')
  await page.goto('/topology')
  const handles = page.locator('.react-flow__node')
  const from = handles.nth(0).locator('.source'),
    to = handles.nth(1).locator('.target')
  await from.dragTo(to)
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Source device')).toHaveValue('device-0')
  await expect(dialog.getByLabel('Destination device')).toHaveValue('device-1')
  await dialog.getByRole('button', { name: 'Save connection' }).click()
  await expect(page.locator('.react-flow__edge')).toHaveCount(1)
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Auto layout' }).click()
  await expect.poll(() => graph.devices[0].position).toBeNull()
  await page.getByRole('button', { name: 'Expand map' }).click()
  await expect(
    page.getByRole('button', { name: 'Exit expanded view' }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Expand map' })).toBeVisible()
})
