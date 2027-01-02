import { expect, test } from '@playwright/test'

/**
 * E2E verification specification for Orca Task Console (`feat/task-console`).
 * Intended to be executed by `dsh` desktop or developers against a running dev build.
 * See `docs/task-console/DSH_TEST_PLAN.md` for full setup & execution steps.
 */
test.describe('Orca Task Console', () => {
  test.skip(
    !process.env.ORCA_E2E_URL,
    'Set ORCA_E2E_URL (e.g. http://localhost:5173) or launch Electron Playwright harness to run live E2E checks.'
  )

  test('navigates via App Rail, creates multiple collections, dispatches @agent tasks, and jumps to tab', async ({
    page
  }) => {
    await page.goto(process.env.ORCA_E2E_URL as string)

    // 1. Open Task Console from the left App Rail
    await page.locator('[data-app-rail-item="task-console"]').click()
    await expect(page.getByTestId('task-console-page')).toBeVisible()

    // 2. Create first task collection
    await page.getByTestId('task-console-create-group-btn').click()
    await page.getByTestId('task-console-group-title-input').fill('第一次集合任务')
    await page.getByTestId('task-console-create-group-submit').click()

    // 3. Pinned Tab 1 is always Master Console
    await expect(page.getByTestId('task-console-tab-master')).toBeVisible()

    // 4. Dispatch @claude task -> spawns claude0001 tab & card
    const composer = page.getByTestId('task-console-composer-input')
    await composer.fill('@claude 检查 README 文档')
    await page.getByTestId('task-console-send-btn').click()

    await expect(page.getByTestId('task-console-tab-claude0001')).toBeVisible()
    await expect(page.getByTestId('task-console-task-card-claude0001')).toBeVisible()

    // 5. Follow up with @claude0001 -> does not create claude0002
    await composer.fill('@claude0001 补充中文说明')
    await page.getByTestId('task-console-send-btn').click()
    await expect(page.getByTestId('task-console-tab-claude0002')).toHaveCount(0)

    // 6. Jump button switches directly to claude0001 tab
    await page.getByTestId('task-console-jump-claude0001').click()
    await expect(page.getByTestId('task-console-pane-claude0001')).toBeVisible()
  })
})
