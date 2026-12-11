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
    const revision = item.commit ? ` | 确认提交: \`${item.commit}\`` : ''
    return `${idx + 1}. ${item.alias} (${item.agent}) | 分支: \`${item.branchName}\`${revision} | 路径: \`${item.worktreePath}\` | 任务: ${summary}${dirtyWarning}`
  })

  return [
    `请作为本次任务集合「${groupTitle}」的主控模型，负责将以下所有已完成的子 worktree 分支依次合并到目标分支 \`${mergePlan.targetBranch}\`（工作目录：\`${mergePlan.worktreePath}\`）：`,
    '',
    ...branchLines,
    '',
    '执行要求：',
    ...(mergePlan.targetCommit
      ? [
          `开始前在指定目录用 Git 核实当前分支和 HEAD，预检确认的起点为 \`${mergePlan.targetCommit}\`。如果不一致、目标有未提交改动或已有 Git 操作正在进行，停止并说明原因。`
        ]
      : []),
    '1. 仅在上面的目标目录操作。按依赖顺序合并，列表有确认提交时执行 `git merge --no-ff <确认提交>`，避免把后来追加的提交带入。',
    '2. 合并结束后运行项目现有的检查和测试。逐项报告命令、实际退出码和失败项；若没有运行，说明原因。列出最终 HEAD 和已合并的任务。',
    '3. **关键规则：如果遇到无法自动安全消解的代码冲突或涉及业务逻辑取舍的冲突，请务必暂停并使用提问工具（Question Card）向我展示冲突文件、双方意图与推荐选项，等待我确认选择后再继续解冲突和提交。**',
    '4. 保留所有子 worktree，不修改它们的分支，也不推送远端。'
  ].join('\n')
}
