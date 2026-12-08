# Orca 任务总控台（Task Console）架构设计与实现说明

## 1. 功能定位与核心交互

**任务总控台（Task Console）** 是集成在 Orca 最左侧 App Rail 的独立一级功能页面，面向「动态增量式多 Agent 并行开发」场景：

1. **App Rail 独立入口 + 左侧多集合体管理**
   - 最左侧 App Rail 新增「任务总控」图标，点击后进入全宽总控页面。
   - 左侧栏包含：**搜索框**、`+` 新建任务集合体按钮、历史/活跃任务集合体列表。
   - 每个「任务集合体」绑定一个基准工作区/仓库（允许多个集合体绑定同一个工作区，用来区分不同批次的任务集合），并配置一个 **主控模型（Master Agent）**。
2. **顶部多标签页布局（总控固定第 1 位）**
   - 选中左侧任意集合体后，右侧主区域顶栏第 1 个标签页**固定为「总控面板」**（不可关闭）。
   - 后续标签页为该集合体动态分发出的子任务窗口（例如 `claude0001`、`codex0001`、`dsh0001`），视觉上平铺在同一个顶栏，但**底层每个子任务各自运行在独立的 Git 子 worktree 与分支中**。
3. **群聊式 `@agent` 派发与自动编号机制**
   - **派发新任务（`@<agent>`）**：在总控输入框输入 `@claude 实现登录校验`（可附带图片），系统自动：
     1. 为该集合体分配递增编号别名（如 `claude0001`，集合体内独立从 `0001` 递增）；
     2. 从绑定工作区自动切出独立子 worktree（分支如 `tc/<groupShortId>/claude0001`）；
     3. 在顶栏自动创建 `claude0001` 标签页（优先原生 Structured Chat，不支持时自动降级为终端 Tab），并将文本与图片附件发送给该 Agent 执行；
     4. 在总控群聊流中插入该任务的追踪卡片（实时显示状态：`执行中 / 待确认 / 已完成 / 错误`，附带「展开摘要」和「跳转」按钮）。
   - **对已有任务二次引导（`@<alias>` 或「跳转」）**：
     - 输入 `@claude0001 改成支持手机号登录`（可附带图片），直接把补充指令转发到 `claude0001` 对应的已有会话，不创建新 worktree 或新标签页；
     - 点击任务卡片上的 **「跳转」** 按钮，立刻切到 `claude0001` 顶栏标签页亲自交互（如果该标签页此前被手动关闭，会自动重新打开并恢复上下文）。
   - **直接与主控模型对话（不带 `@`）**：
     - 输入框不带 `@` 直接发送文字或图片，默认发送给当前集合体的 **主控模型**，可用于拆解思路、汇总各子任务进度或直接发起合并。
   - **子任务的工作目录与审批**：
     - 普通子任务从独立 Worktree 启动，任务标签页显示实际路径。Agent 可以读取其宿主允许访问的其他目录。
     - 子任务使用 Agent 的人工审批模式。需要写入 Worktree 之外时，Agent 应说明路径、操作及原因，并通过原生审批卡片等待用户确认。实际允许读取的范围、工作区内是否也需审批，以及可授予的权限取决于 Agent 宿主。
4. **多模态图片支持**
   - 总控面板输入框支持 `Ctrl+V` 粘贴剪贴板图片、拖拽图片、点击按钮选择本地图片。
   - 图片统一落盘到 `<userData>/task-console/attachments/<groupId>/`，数据库仅记录元数据与本地路径；无论是派发新任务、追加引导还是发给主控模型，图片均随消息一并传递。
5. **主控面板原生提问卡片（Question Card）透传**
   - 当集合体内任意子 Agent（如 `claude0001`）或负责合并的主控模型需要征求用户意见/权限确认时，主控面板直接复用 Orca 原生 `NativeChatStructuredQuestionCard` 弹出交互卡片（标注来源如 `claude0001 提问`，多条同时提问时支持 `1/N` 翻页）。
   - 用户在主控面板选择选项或填写自定义答案并点击「提交」后，结果直接通过 `agentSession.respondToQuestion` / `agentSession.respondToApproval` 回传给对应会话，无需跳转标签页。
6. **一键合并本组 Worktree**
   - 点击总控面板的 **「合并本组 Worktree」** 后，系统默认从基准分支切出独立集成分支（如 `merge/<groupSlug>`，也可选直接合回当前分支），将本组所有已完成子任务的分支、worktree 路径及任务描述交给**主控模型**依次合并。
   - 若遇到无法自动安全消解的代码冲突，主控模型通过原生 Question Card 弹出冲突文件与推荐方案询问用户，确认后再继续合并并跑验证。

---

## 2. 独立持久化方案（SQLite + 附件目录）

为避免与 Orca 上游高频迭代产生数据库迁移冲突，任务总控台采用**完全独立的持久化存储**：

- **数据库路径**：`<app.getPath('userData')>/task-console/task-console.db`
- **引擎**：直接复用 Orca 内置的 `src/main/sqlite/sync-database.ts`（基于 Node 24 内置 `node:sqlite`，**Windows 下零原生 C++ 编译依赖**）；当运行环境不支持 `node:sqlite`（如旧版 Node 单元测试）时自动回退至同目录 JSON 文件存储。
- **附件路径**：`<app.getPath('userData')>/task-console/attachments/<groupId>/<attachmentId>.<ext>`

### 核心数据表 Schema

| 表名                    | 主要字段                                                                                                                                                                                                       | 说明                                        |
| :---------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------ |
| `task_console_groups`   | `id`, `title`, `workspace_id`, `repo_id`, `repo_path`, `base_branch`, `master_agent`, `master_session_id`, `created_at`, `updated_at`                                                                          | 任务集合体（左侧列表项）                    |
| `task_console_tasks`    | `id`, `group_id`, `alias`, `agent`, `title`, `prompt`, `status`, `worktree_id`, `worktree_path`, `branch_name`, `session_id`, `tab_id`, `surface`, `last_summary`, `error_message`, `created_at`, `updated_at` | 已分发的子任务（`UNIQUE(group_id, alias)`） |
| `task_console_messages` | `id`, `group_id`, `sender_kind`, `sender_alias`, `target_alias`, `content`, `attachments_json`, `task_id`, `created_at`                                                                                        | 总控群聊消息流与多模态附件索引              |

---

## 3. 代码结构与上游极简侵入点

### 新增独立模块目录

- `src/shared/task-console/`：共享类型、`@agent` 路由与编号解析器、合并提示词生成器及单元测试。
- `src/main/task-console/`：独立 SQLite/JSON 存储层、多模态图片附件落盘服务、Git 集成分支与冲突检测工具。
- `src/main/ipc/task-console.ts`：主进程 IPC 处理器（`taskConsole:*`）。
- `src/preload/api/task-console/`：Preload 安全桥接（`window.api.taskConsole`）。
- `src/renderer/src/components/task-console/`：Zustand Store、调度器、左侧集合体栏、顶栏 Tab、群聊总控台、原生提问卡片透传浮层、主页面 `TaskConsolePage.tsx`。
- `tests/e2e/task-console.spec.ts`：面向 Electron Playwright 的端到端测试骨架。

### 对 Orca 原生文件的最小挂载修改

仅在以下入口文件增加极少量注册/挂载行，后续 `git rebase` 上游冲突极低：

1. `src/shared/settings/global-settings-types.ts` & `default-global-settings.ts`：新增 `showTaskConsoleButton` 开关（默认 `true`）。
2. `src/shared/ui-chrome/ui-chrome-types.ts`：`TopLevelView` 新增 `'task-console'`。
3. `src/renderer/src/store/slices/ui/`（`ui-slice-contract-core.ts`、`ui-slice-task-actions.ts`、`ui-slice-view-actions.ts`）：新增 `openTaskConsolePage` / `closeTaskConsolePage`。
4. `src/renderer/src/components/app-rail/`（`app-rail-layout.ts`、`AppRailButton.tsx`、`app-rail-destinations.ts`、`AppRail.tsx`）：在 App Rail 注册 `'task-console'` 图标与标签。
5. `src/renderer/src/app-shell/AppWorkspaceShell.tsx`：挂载 `{activeView === 'task-console' ? <TaskConsolePage /> : null}`。
6. `src/main/ipc/register-core-handlers/lazy-secondary-ipc-handlers.ts`：懒加载注册 `TASK_CONSOLE_IPC_CHANNELS`。
7. `src/preload/api-types.ts` & `src/preload/index.ts`：暴露 `window.api.taskConsole`。

---

## 4. 仿「新建 bot」自定义智能体预设与标签页实时切模型

1. **自定义智能体预设（`task_console_agent_profiles`）**
   - 左侧栏提供「新建 / 管理」入口，弹窗仿照 Orca 原生「新建 bot」体验：支持配置头像、`@` 呼出标识（如 `claude1`、`claude2`）、显示名称、角色系统提示词、底层智能体、默认模型 ID、推理档位、权限模式，以及**进程级环境变量覆盖**（`ANTHROPIC_BASE_URL`、`ANTHROPIC_API_KEY`、`ANTHROPIC_MODEL`、`CLAUDE_CONFIG_DIR`）。
   - 进程级注入不改动全局 `~/.claude/settings.json`，因此 `@claude1`（DeepSeek）与 `@claude2`（GLM）可在同一窗口并行运行且互不串台；编号自动按 `claude1-0001`、`claude2-0001` 隔离递增。
2. **标签页内实时切换旗舰模型（`TaskConsoleTaskModelBar`）**
   - 每个已分发任务标签页顶部均挂载模型/预设切换栏：
     - **同网关切模型**：直接通过 `agentSession.options` + 下次 `agentSession.send` 更新模型与推理档位，**完整保留原会话上下文**；
     - **跨网关/跨 CC Switch 预设切模型**：自动在**原任务 worktree 目录与分支**内启动新配置接力会话，完整保留已修改代码，并在总控群聊流记录切换日志。

---

## 5. 三层 Markdown 提示词优先级（`项目 > 控制台 > 通用`）

由 `src/main/task-console/task-console-prompt-resolver.ts` 在派发任务时实时解析并叠加注入，若存在规则冲突严格按以下优先级裁决：

1. **优先级 1（最高）· 项目下 `.md`**：自动读取当前 worktree 根目录的 `AGENTS.md`（若不存在则回退查找 `AGENT.md`、`CLAUDE.md`）。
2. **优先级 2 · 控制台/智能体设置 `.md`**：读取集合体或自定义智能体预设绑定的 `promptMdPath` 文件内容及内联 `systemPrompt`。
3. **优先级 3（兜底）· 全局通用 `.md`**：读取 `<userData>/task-console/GLOBAL_AGENTS.md`（可在「新建 / 管理」弹窗底部直接编辑保存）。

---

## 6. 智能路由（`@suggest` / `@智能建议` 与 `@auto` / `@全自动`）

- **默认行为**：不带 `@` 时默认为 **「主控聊天」**。
- **互斥三态小开关**：输入框工具栏提供 `主控聊天` / `智能建议` / `全自动路由` 三选一互斥切换，也可在任意模式下通过显式指令覆盖：
  - **`@suggest 任务描述` / `@智能建议 任务描述`**：分析任务与所有已配置智能体预设的特长，在主控面板弹出原生 Question Card 给出 2～4 个带理由的推荐选项，确认提交后立即自动切独立 worktree 并开顶栏 Tab 派发；
  - **`@auto 任务描述` / `@全自动 任务描述`**：自动选定最优智能体并立即创建 worktree 与顶栏 Tab 派发，同时在群聊记录路由理由；
  - **互斥校验**：同一条消息中同时包含 `@suggest` 与 `@auto` 会被解析器拦截并提示二选一。

---

## 7. 跨智能体上下文引用与右侧详情预览抽屉

- **编号入群、不建冗余 Worktree**：发送 `@dsh 核对一下 @claude1-0001 的改动` 或 `@codex 评审一下 @claude1-0001 的方案` 时，系统照常为新成员分配编号（`@dsh0001`、`@codex0001`）以便追问和被后续任务引用，但自动识别为只读核验/评审任务（`taskKind = 'reference'`），直接只读挂载 `@claude1-0001` 的 worktree 目录，**不新建 Git 分支、不进入最终 Worktree 合并队列**。
- **跨任务接力引用**：当发送 `@claude1-0001 结合 @codex0001 的评审意见开始改代码` 时，自动提取 `@codex0001` 的结论摘要并注入给 `@claude1-0001`。
- **右侧滑出预览抽屉（`TaskConsolePreviewDrawer`）**：在主控面板点击任意任务卡片的「预览」，右侧即滑出完整结论与相关群聊记录，支持边看右边评审意见边在左侧输入框继续下达指令，也可一键「引用给其他 Agent」或「跳转 Tab」。

- **路由模型独立配置**：在「新建 / 管理」弹窗的路由配置区可分别为 `@suggest`（建议配旗舰强推理模型，如 `claude-opus-4-6`）与 `@auto`（建议配轻量快速模型或本地零 Token 规则分类）指定不同智能体与模型 ID，持久化至 `task_console_settings`。
