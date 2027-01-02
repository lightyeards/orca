export default async function smoke({ page }) {
  const onboarding = page.locator('[data-onboarding-overlay="true"]')
  await onboarding.waitFor({ timeout: 15000 }).catch(() => {})
  if (await onboarding.isVisible()) {
    await onboarding.getByText(/^(稍后设置|Set up later|Maybe later)$/i).click()
    await onboarding.waitFor({ state: 'hidden' })
  }
  await page.addLocatorHandler(
    page.getByRole('dialog').filter({ hasText: 'Orca Bots' }),
    async () => {
      await page.keyboard.press('Escape')
    }
  )
  const rail = page.locator('[data-app-rail-item="task-console"]')
  const create = page.getByTestId('task-console-create-group-btn')
  await rail.click()
  try {
    await create.click({ timeout: 10000 })
  } catch (error) {
    // Initial workspace restoration can replace the sidebar before the first click lands.
    if (error.name !== 'TimeoutError' || (await rail.getAttribute('aria-pressed')) !== 'false') {
      throw error
    }
    await rail.click()
    await create.click()
  }
  await page.getByTestId('task-console-group-title-input').waitFor()
  return { collectionForm: true }
}
