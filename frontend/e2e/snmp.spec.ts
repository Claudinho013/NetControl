import { expect, test } from '@playwright/test'

test('SNMP viewer sees telemetry without configuration controls', async ({
  page,
}) => {
  await page.route('**/health', (r) =>
    r.fulfill({ json: { status: 'healthy', service: 'test' } }),
  )
  await page.route('**/api/**', (r) => {
    const path = new URL(r.request().url()).pathname
    if (path.endsWith('/auth/me'))
      return r.fulfill({ json: { username: 'viewer', role: 'viewer' } })
    if (path.endsWith('/snmp'))
      return r.fulfill({
        json: [
          {
            id: 'lab',
            name: 'Lab server',
            ip_address: '127.0.0.1',
            profile: { credential_ref: 'lab', port: 161, enabled: true },
          },
        ],
      })
    if (path.endsWith('/samples'))
      return r.fulfill({
        json: [
          {
            collected_at: '2026-12-01T12:00:00Z',
            status: 'ok',
            metrics: { cpu_pct: 25, memory_pct: 50, interfaces: [] },
          },
        ],
      })
    return r.fulfill({ status: 404, json: {} })
  })
  await page.goto('/monitoring')
  await expect(page.getByText('25.0%')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save profile' })).toHaveCount(
    0,
  )
  await expect(page.getByText('No traffic samples yet')).toBeVisible()
  for (const width of [375, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(page.getByText('25.0%')).toBeVisible()
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      )
      .toBe(true)
    await page.screenshot({
      path: test.info().outputPath(`snmp-${width}.png`),
      fullPage: true,
    })
  }
})
