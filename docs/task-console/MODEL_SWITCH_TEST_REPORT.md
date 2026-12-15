# Orca 任务内切换模型：测试报告与 Windows 验收

测试分支：`lightyeards/orca` 的 `feat/task-console`。验收目标：从总控派给 GLM Bot 的任务，可以在同一个标签页改走 DeepSeek；Bot、任务名、Claude Agent、Worktree 和后续新任务的默认模型都不变。

## 1. 实现范围

- **发任务选 Bot，任务内选模型**。例如总控输入 `@claudeglm` 会创建编号任务；标签页提供「模型来源（CC Switch）」「模型名称」和「切换模型」，不再提供更换 Bot 或 Agent 的选项。
- **跨厂商切换**：在原 Worktree 新建 Claude 接力会话，使用目标 CC Switch 条目的端点、密钥和明确填写的模型 ID。不会修改 Bot 预设，不会更改 CC Switch 当前活跃供应商，也不必启动 CC Switch。
- **切换限制**：回合仍在输出、等待审批/输入，或旧会话仍有排队消息时，不能切换。若原会话因额度不足已经结束，可以接力。跨厂商接力前会关闭旧运行会话，保留其本地历史，避免它在额度恢复后和新会话同时修改同一个 Worktree。
- **上下文**：接力请求带入原始任务、原 Bot 指令及最近的用户/助手文字对话（最多读取尾部 200 条日志记录，文字摘录上限 24,000 字符），包括能从历史中读到的近期补充要求和已输出的部分答复。不是跨厂商迁移整个 Claude 会话；附件、工具日志和内部推理不会自动重发。需要原图时，请在新会话里重新附上。
- **凭据范围**：Claude 必须与 CC Switch 数据库在同一宿主机。仅支持保存了真实 API Key/Bearer Token、可直接调用 Anthropic Messages 的条目，不支持依赖 CC Switch 代理转换、WSL 或远程读取。选另一家供应商时用具体模型 ID，不要用 `sonnet`、`opus`、`default` 等档位别名。已经在旧版本误切换归属的历史任务不会自动修复，建议新建任务验收。

## 2. 云端验证

| 检查                                 | 结果                                                                                                                                                                            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vitest 定向测试                      | 5 个文件、19 项通过。覆盖任务编号、任务和供应商绑定持久化、Bot 默认模型不变、旧会话迟到的状态更新不覆盖新绑定、忙时拒绝、交接文字范围，以及原生会话关闭后不再按旧额度自动续跑。 |
| 改动文件的格式、lint 和 Git 差异检查 | 通过。                                                                                                                                                                          |
| 全量 `pnpm check:changed`            | 云环境不允许构建工具创建 Unix socket，未通过完整门禁。                                                                                                                          |
| 单独运行渲染端和主进程类型检查       | 两次均被云环境终止（退出码 137），没有可报告的完整类型检查结果。                                                                                                                |
| Windows/Electron、真实 GLM/DeepSeek  | 未运行；以第 4 节实测为准。                                                                                                                                                     |

在本地复跑定向测试（PowerShell）：

```powershell
$env:ORCA_BACKGROUND_LAUNCH = '1'
pnpm test src/main/task-console/task-console-session-env.test.ts src/main/task-console/task-console-db.test.ts src/shared/task-console/task-console-mention-parser.test.ts src/renderer/src/components/task-console/task-console-model-handoff.test.ts src/main/native-chat/agent-session-wire/host/testing/structured-agent-session-usage-limit-closed-chat.test.ts --maxWorkers=2
```

自动测试使用模拟 SQLite 供应商和测试凭据，不调用真实模型；测试通过不代表 Windows 上已经联调成功。

## 3. Windows 准备

用已有 Orca 开发环境和一个**临时 Git 仓库/集合体**，避免测试任务修改正式项目。如果当前有未提交的改动，先保留，不要硬重置。

```powershell
git fetch origin
git switch feat/task-console
git pull --ff-only origin feat/task-console
git log -1 --oneline
node --version
pnpm --version
Test-Path (Join-Path $HOME '.cc-switch\cc-switch.db')
Get-Command claude
pnpm install --frozen-lockfile
pnpm dev
```

首次检出且本地没有该分支时，用 `git switch --track origin/feat/task-console` 替代 `git switch feat/task-console`。Node 与 pnpm 版本以仓库 `package.json` 为准。通过 Windows 本机运行 Orca 和 Claude，不从 WSL 启动。

1. 在 CC Switch 的 **Claude** 分类里已有两条独立的直连条目：GLM 和 DeepSeek。记录供应商显示名称和可用模型 ID，不抄录密钥。可以退出 CC Switch 后测试。
2. Orca Task Console 里建两个 Claude Bot。例如 `claudeglm` 与 `claudedeepseek`，分别绑定 GLM 和 DeepSeek，给两个 Bot 选不同的 SVG 头像方便识别。在空集合体里，第一个 GLM 任务应为 `@claudeglm0001`；非空集合体按下一个编号验收。
3. 测试期间只在临时 Worktree 留一个 `orca-handoff-check.txt` 文件；不提交也不合并。

## 4. Windows 验收清单

| 项目                | 操作                                                                                                                                         | 通过标准                                                                                                                                              |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01 派发与身份       | 总控发送 `@claudeglm 在当前 Worktree 新建 orca-handoff-check.txt，仅写第一行 before-switch，不要提交。`                                      | 生成独立标签页和 `@claudeglm0001`；头像属于 GLM Bot；模型来源/平台用量显示 GLM。记下工作目录路径。                                                    |
| 02 忙时拦截         | 在该标签页发一段能持续输出的请求，输出中尝试切到 DeepSeek；有审批或排队消息时也分别试一次。                                                  | 输出或待审批时切换控件禁用；旧会话有排队消息时拒绝切换，不丢消息。结束、停止或清空排队后可操作。                                                      |
| 03 上下文           | 停稳后在原任务追问，要求“记住验收口令 `orca-local-473`，仅回复记住，不要写入文件”。然后选择 DeepSeek 条目及其实际模型 ID，点击「切换模型」。 | 仍在同一个任务和标签页，名称、GLM Bot 头像和工作目录不变；显示 DeepSeek 来源和模型，旧会话停止。接力后问最近约定的口令，应能答出，且原来文件还在。    |
| 04 确认实际路由     | 用一次短追问让模型读取该文件并追加 `after-switch`，查看两家平台请求/用量记录。                                                               | 第二次请求确实走 DeepSeek，GLM 没有接到这次追问；文件包含两行且位于原 Worktree。不要以模型自称或界面文字作为路由证据。                                |
| 05 总控追问和新派发 | 总控向 `@claudeglm0001` 追问一次，再向 `@claudeglm` 派一个新任务。                                                                           | 编号任务继续走 DeepSeek；新任务生成另一个编号并走 GLM。原 Bot 默认模型和 CC Switch 活跃提供商均未变化。                                               |
| 06 重启与切回       | 关闭并重开 Orca，打开旧任务，再从 DeepSeek 切回 GLM。                                                                                        | 重启后旧任务仍显示 DeepSeek；切回后同一编号、标签页及 Worktree 开始使用 GLM，近期文字仍可接上。                                                       |
| 07 额度失败接力     | GLM 自然触发限流/额度不足时，等该轮报错结束再切到 DeepSeek。不要为测试故意消耗真实额度。                                                     | 报错后可切换；新供应商接力，旧供应商不再自动恢复执行该任务。观察 Worktree 只有接力会话在操作。                                                        |
| 08 配置失败不串用   | 在短任务空闲时选一个明确不兼容的 CC Switch 测试条目（例如依赖协议转换），或选完后删掉该测试条目，再点切换。                                  | 不兼容/缺失条目应被拒绝，旧任务和原会话仍在。若兼容条目上线后才遇到真实 401/429，则新会话显示错误，可在原任务标签页更正模型或切回，不静默走别的厂商。 |

## 5. 反馈格式

```text
提交：
Windows / Node / pnpm：
用例编号与结果：
旧模型来源 → 目标模型来源（只写显示名）：
预期 / 实际：
失败前状态（输出中、已结束、额度错误、待审批）：
是否更改了任务名、头像、工作目录：
两家平台请求记录（脱敏）：
```

不要附带数据库、API Key、Bearer Token、完整请求头或未经脱敏的日志。
