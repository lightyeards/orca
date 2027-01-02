import { translate } from '@/i18n/i18n'

export function buildTaskConsoleGitInitPrompt(params: {
  repoPath: string
  isGitRepo: boolean
}): string {
  const state = params.isGitRepo
    ? translate(
        'settings.taskConsole.env.aiPromptHasGit',
        'This folder already has a .git directory but no initial commit yet.'
      )
    : translate(
        'settings.taskConsole.env.aiPromptNotGit',
        'This folder is not a Git repository yet.'
      )

  return translate(
    'settings.taskConsole.env.aiPromptBody',
    'Please help prepare Git version control for this project folder ({{path}}). {{state}}\n\nFollow these steps strictly:\n1. Inspect the folder read-only first (top-level and key subdirectories, approximate file counts and sizes, existing .gitignore, sensitive files such as .env / keys / credentials / local DBs, dependencies/venvs, caches, and test/acceptance/export/media outputs).\n2. Do NOT create or edit any files and do NOT run git init, git add, or git commit before I explicitly confirm.\n3. Present a clear review plan with:\n   - Directories/files recommended to track in Git\n   - Proposed .gitignore rules (or additions to the existing .gitignore) for test/acceptance outputs, generated artifacts, caches, dependencies, and secrets\n   - Any ambiguous directories/files for me to decide on\n   - Estimated file count and total size of the initial commit (verify it stays within 5,000 files and 256 MiB)\n4. After I confirm or adjust the plan, write/update .gitignore, verify the resulting file list stays clean and within limits, then run git init (if not already a Git repository), stage the files, and create the initial commit (using a fallback commit identity if local Git user.name/user.email is unset). Report the initialized branch and commit summary; Orca will automatically detect the repository and bind the Worktree environment.',
    { path: params.repoPath, state }
  )
}
