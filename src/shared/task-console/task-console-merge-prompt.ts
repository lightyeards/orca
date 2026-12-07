import type { PrepareGroupMergeResult } from './task-console-types'

/**
 * Build the structured instruction sent to the Master Console model when merging
 * all completed child worktree branches for a Task Collection.
 */
export function buildGroupMergePrompt(
  groupTitle: string,
  mergePlan: PrepareGroupMergeResult
): string {
  const branchLines = mergePlan.branchesToMerge.map((item, idx) => {
    const dirtyWarning = item.hasUncommittedChanges
      ? ' [注意：该 worktree 存在未提交改动，合并前请先检查并按需提交]'
      : ''
    const summary = item.prompt.replace(/\s+/g, ' ').trim().slice(0, 140)
    return `${idx + 1}. ${item.alias} (${item.agent}) | 分支: \`${item.branchName}\` | 路径: \`${item.worktreePath}\` | 任务: ${summary}${dirtyWarning}`
  })

  return [
    `请作为本次任务集合「${groupTitle}」的主控模型，负责将以下所有已完成的子 worktree 分支依次合并到目标分支 \`${mergePlan.targetBranch}\`（工作目录：\`${mergePlan.worktreePath}\`）：`,
    '',
    ...branchLines,
    '',
    '执行要求：',
    '1. 按依赖顺序或改动面从小到大依次执行 `git merge --no-ff <branch>`。',
    '2. 每合并完一个分支，检查改动完整性；若所有分支无冲突合并成功，运行项目检查/测试并汇报汇总结果。',
    '3. **关键规则：如果遇到无法自动安全消解的代码冲突或涉及业务逻辑取舍的冲突，请务必暂停并使用提问工具（Question Card）向我展示冲突文件、双方意图与推荐选项，等待我确认选择后再继续解冲突和提交。**',
    '4. 合并完成后不要自动删除子 worktree，等待我最终确认后再清理。'
  ].join('\n')
}
