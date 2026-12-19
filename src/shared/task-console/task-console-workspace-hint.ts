export function taskConsoleWorkspaceHint(path: string): string {
  return `外层工作区路径（仅供定位脚本等辅助文件）${JSON.stringify(path)}。请在当前分配的工作目录内开发。外层文件不随 Worktree 隔离，访问须遵守宿主权限，执行脚本前核对其目标目录。`
}
