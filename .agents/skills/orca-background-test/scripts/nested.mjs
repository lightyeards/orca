import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import smoke from './smoke.mjs'

export default async function nested(context) {
  const { page, workspace } = context
  const repo = join(workspace, 'example')
  mkdirSync(repo)
  writeFileSync(join(workspace, 'build.ps1'), '# fixture')
  const git = (...args) =>
    execFileSync('git', args, { cwd: repo, windowsHide: true, stdio: 'pipe', env: context.env })
  git('init', '-q')
  git('symbolic-ref', 'HEAD', 'refs/heads/local/integration')
  git(
    '-c',
    'user.name=Fixture',
    '-c',
    'user.email=fixture@example.invalid',
    'commit',
    '--allow-empty',
    '-qm',
    'fixture'
  )
  await smoke(context)
  const parent = await page.evaluate(
    (path) => window.api.repos.add({ path, kind: 'folder' }),
    workspace
  )
  assert.ok(parent.repo, parent.error)
  const id = (name) => page.getByTestId(`task-console-${name}`)
  const form = id('create-group-form')
  await form.getByText(/^(刷新项目|Refresh projects)$/i).click()
  await id('group-title-input').fill('Nested fixture')
  await id('project-select').click()
  await page.getByRole('option', { name: parent.repo.displayName, exact: true }).click()
  const button = form.getByText(/^(切换到|Switch to) example$/i)
  await button.waitFor()
  assert.equal(await id('env-setup-btn').count(), 0)
  await button.click()
  await id('project-select').filter({ hasText: 'example' }).waitFor()
  await form.getByText(/Worktree.*local\/integration/).waitFor()
  assert.equal(await id('project-select').innerText(), 'example')
  await id('create-group-submit').click()
  await form.waitFor({ state: 'hidden' })
  const group = await page.evaluate(async () =>
    (await window.api.taskConsole.listGroups()).find((g) => g.title === 'Nested fixture')
  )
  assert.equal(realpathSync.native(group.repoPath), realpathSync.native(repo))
  assert.equal(realpathSync.native(group.outerWorkspacePath), realpathSync.native(workspace))
  assert.equal(group.baseBranch, 'local/integration')
  assert.equal(existsSync(join(workspace, '.git')), false)
  return { branch: group.baseBranch, switched: true, outerWorkspacePreserved: true }
}
