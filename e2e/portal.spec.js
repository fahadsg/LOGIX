import { test, expect } from '@playwright/test'

const login = async (page, role) => {
  await page.goto('/login')
  await page.getByRole('button', { name: new RegExp(role) }).click()
  await expect(page.getByRole('button', { name: 'Account menu' })).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e })
  await page.addInitScript(() => { if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('logix:lang', 'en'); sessionStorage.setItem('init', '1') } })
})

test('signed-out users are sent to the sign-in page', async ({ page }) => {
  await page.goto('/fleet')
  await expect(page).toHaveURL(/\/login$/)
})

test('dispatcher creates a shipment and assigns a truck', async ({ page }) => {
  await login(page, 'Dispatcher')
  await expect(page.getByRole('link', { name: 'Billing' })).toHaveCount(0)
  await page.goto('/shipments/new')
  await page.getByRole('button', { name: 'Create shipment' }).click()
  await expect(page.getByText('Choose a customer')).toBeVisible()
  await page.getByLabel('Customer').selectOption({ label: 'Najd Foods' })
  await page.getByLabel('Destination').selectOption('Dammam')
  await page.getByLabel('Weight (kg)').fill('640')
  await page.getByRole('button', { name: 'Create shipment' }).click()
  await expect(page).toHaveURL(/\/shipments\/SHP-\d+$/)
  const vehicle = page.getByLabel('Assigned vehicle')
  await vehicle.selectOption({ index: 1 })
  const truck = (await vehicle.inputValue())
  await page.goto('/fleet')
  await expect(page.getByRole('row', { name: new RegExp(truck) })).toContainText('On trip')
})

test('customer only sees their own data and can book', async ({ page }) => {
  await login(page, 'Customer')
  for (const hidden of ['Fleet', 'Customers', 'Live map', 'Settings']) await expect(page.getByRole('link', { name: hidden })).toHaveCount(0)
  await page.goto('/shipments')
  await expect(page.locator('tbody tr').first()).toBeVisible()
  const customers = await page.locator('tbody tr td:nth-child(2)').allTextContents()
  expect(new Set(customers)).toEqual(new Set(['Gulf Pharma']))
  await page.goto('/fleet')
  await expect(page).toHaveURL(/\/$/)
  await page.goto('/shipments/new')
  await page.getByLabel('Weight (kg)').fill('42')
  await page.getByRole('button', { name: 'Book shipment' }).click()
  await expect(page.getByText('Pending').first()).toBeVisible()
  await expect(page.getByText('Dispatch')).toHaveCount(0)
})

test('admin invoices delivered shipments and the change is in the activity log', async ({ page }) => {
  await login(page, 'Admin')
  await page.goto('/billing')
  await expect(page.locator('tbody tr').first()).toBeVisible()
  const before = await page.locator('tbody tr').count()
  await page.getByRole('button', { name: /Invoice \d+ delivered shipment/ }).click()
  await expect(page.getByRole('button', { name: 'All delivered shipments invoiced' })).toBeDisabled()
  expect(await page.locator('tbody tr').count()).toBeGreaterThan(before)
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Activity' }).click()
  await expect(page.getByText(/created invoice/).first()).toBeVisible()
})

test('admin invites a teammate', async ({ page }) => {
  await login(page, 'Admin')
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Team' }).click()
  await page.getByLabel('Email').fill('new.person@example.com')
  await page.getByRole('button', { name: 'Send invite' }).click()
  await expect(page.getByText('new.person@example.com')).toBeVisible()
  await page.getByLabel('Email').fill('new.person@example.com')
  await page.getByRole('button', { name: 'Send invite' }).click()
  await expect(page.getByText('This email is already on the team or invited')).toBeVisible()
})

test('Arabic switches the whole interface to right-to-left', async ({ page }) => {
  await login(page, 'Admin')
  await page.getByRole('button', { name: 'العربية' }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.getByRole('link', { name: 'الشحنات' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'نظرة عامة على العمليات' })).toBeVisible()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar')
})

test('notifications list problems and can be marked read', async ({ page }) => {
  await login(page, 'Admin')
  const bell = page.getByRole('button', { name: 'Notifications' })
  await expect(bell).toContainText(/\d/)
  await bell.click()
  await expect(page.getByText(/is delayed/).first()).toBeVisible()
  await page.getByRole('button', { name: 'Mark all as read' }).click()
  await expect(bell).not.toContainText(/\d/)
})
