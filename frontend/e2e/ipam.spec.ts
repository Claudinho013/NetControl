import { expect, test } from '@playwright/test'

test('IPAM viewer sees inventory conflicts across screen sizes', async ({
  page,
}) => {
  const subnet = {
    id: 'lab',
    name: 'Lab network',
    cidr: '192.0.2.0/24',
    vlan: 10,
    capacity: '254',
    first: '192.0.2.1',
    last: '192.0.2.254',
    version: 4,
  }
  await page.route('**/health', (r) =>
    r.fulfill({ json: { status: 'healthy', service: 'test' } }),
  )
  await page.route('**/api/**', (r) => {
    const path = new URL(r.request().url()).pathname
    if (path.endsWith('/auth/me'))
      return r.fulfill({ json: { username: 'viewer', role: 'viewer' } })
    if (path.endsWith('/ipam/subnets')) return r.fulfill({ json: [subnet] })
    if (path.endsWith('/ipam/subnets/lab'))
      return r.fulfill({
        json: {
          ...subnet,
          occupied: 1,
          conflicts: 1,
          reserved: 0,
          entries: [
            {
              address: '192.0.2.1',
              devices: [
                { id: 'a', name: 'Server A' },
                { id: 'b', name: 'Server B' },
              ],
              reservation: null,
            },
          ],
        },
      })
    return r.fulfill({ status: 404, json: {} })
  })
  await page.goto('/ipam')
  await page.getByRole('button', { name: /Lab network/ }).click()
  await expect(page.getByText('Server A')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reserve IP' })).toHaveCount(0)
  for (const width of [375, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      )
      .toBe(true)
    await page.screenshot({
      path: test.info().outputPath(`ipam-${width}.png`),
      fullPage: true,
    })
  }
})
