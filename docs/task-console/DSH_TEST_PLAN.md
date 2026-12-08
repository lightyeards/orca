# Orca 任务总控台（Task Console）测试与验收文档（面向 `dsh` 桌面版）

本文档用于指导 **`dsh`（DeepSeek Harness 桌面版）** 或开发者对 `feat/task-console` 分支的新增功能进行两层验证：
- **第一层（自动化代码与 E2E 验证）**：由 `dsh` 在本地项目目录通过终端命令自动执行。
- **第二层（真实多 Agent 与多模态联调验收）**：启动开发版 Orca 后按场景逐项核对。

---

## 前置环境要求（Windows / macOS / Linux）

- **Node.js**：`24.x`（与 `package.json` 的 `engines.node` 一致，内置 `node:sqlite`）
- **包管理器**：`pnpm@12.18.0`（`corepack enable`）
- **仓库分支**：`feat/task-console`
- **本地可用 Agent CLI**（第二层真实联调所需）：至少配置 1~2 个可用 Agent（如 `claude`、`codex`、`dsh`）

---

## 第一层：交给 `dsh` 自动执行的验证指令

可以直接将本节命令交给 `dsh` 依次运行，任何一步失败即记录日志并定位修复：

### 1. 安装依赖与类型检查
```bash
pnpm install
pnpm run tc
```
**通过标准**：退出码为 `0`，`src/shared/task-console`、`src/main/task-console`、`src/preload/api/task-console`、`src/renderer/src/components/task-console` 及 App Rail 挂载点零 TypeScript 错误。

### 2. 运行任务总控核心单元测试
```bash
pnpm vitest run --config config/vitest.config.ts \
  src/shared/task-console/task-console-mention-parser.test.ts \
  src/shared/task-console/task-console-auto-router.test.ts \
  src/main/task-console/task-console-db.test.ts \
  src/main/task-console/task-console-prompt-resolver.test.ts
```
**覆盖的核心断言**：
- `@claude 任务A` 解析为 `spawn`（新建任务），并分配 `claude0001`；
- 同一集合体再次 `@claude 任务B` 分配 `claude0002`，不同集合体独立重新从 `0001` 编号；
- `@claude0001 补充要求` 解析为 `followup`，精确路由至已有任务而不新建；
- 不带 `@` 的纯文本或带图片消息解析为 `master`，默认发给主控模型；
- 独立 SQLite 数据库（`task-console.db`）的创建、集合体增删改查、关键词搜索、任务状态更新、带图片附件消息持久化、重启重连后完整恢复；
- 合并提示词生成器正确汇总所有已完成分支、忽略未完成/错误分支，并包含「冲突时通过提问卡片询问用户」指令。

### 3. 运行变更代码静态检查与构建
```bash
pnpm run check:changed
pnpm run build:electron-vite
```
**通过标准**：静态检查无新增报错，Electron 主进程 / Preload / 渲染进程构建成功产出 `out/` 目录。

### 4. 运行 Playwright E2E 自动化测试（可选，需桌面图形环境）
```bash
pnpm playwright test tests/e2e/task-console.spec.ts
```
**验证要点**：
- App Rail 出现「任务总控」图标并可切换进入；
- 左侧搜索栏、`+` 新建集合体弹窗正常工作；
- 顶栏固定显示第 1 个「总控面板」Tab，派发任务后自动新增后续 Tab；
- 点击跳转按钮可切换至对应任务 Tab。

---

## 第二层：真实多 Agent 端到端功能验收清单

启动开发版 Orca（`pnpm dev`）后，按以下 8 个场景逐一验证并在 `[ ]` 打勾：

### 场景 1：App Rail 入口与多集合体绑定同一工作区
- [ ] 点击最左侧 App Rail 新增的「任务总控」图标，进入任务总控页面。
- [ ] 点击左侧栏 `+`，创建「集合体 1」，绑定本地测试仓库（如 `context-dictate`），选择主控模型。
- [ ] 再次点击 `+`，创建「集合体 2」，绑定**同一个**测试仓库。
- [ ] 在左侧搜索框输入关键词，能实时过滤集合体列表。

### 场景 2：`@agent` 自动编号与独立 Worktree 创建
- [ ] 在「集合体 1」总控面板输入 `@claude 检查 README 并补充一条注释`，发送。
- [ ] 确认顶栏第 1 个标签固定为「总控面板」，右侧自动新增 `claude0001` 标签页。
- [ ] 在终端执行 `git worktree list`，确认已为 `claude0001` 创建独立子 worktree 与分支。
- [ ] 再次输入 `@claude 创建一个临时测试文件 test-b.txt`，确认新增 `claude0002` 标签页与第二个独立子 worktree。
- [ ] 切到「集合体 2」发 `@claude 任务X`，确认编号独立从 `claude0001` 开始。

### 场景 3：群聊式二次引导（`@claude0001`）与「跳转」按钮
- [ ] 在总控面板输入 `@`，确认弹出补全列表（同时列出可用 Agent 如 `@claude` / `@codex` / `@dsh`，以及当前群内已存在的 `@claude0001`、`@claude0002`）。
- [ ] 发送 `@claude0001 把刚才的注释改成中文`，确认**没有**新增标签页或新 worktree，指令直接进入 `claude0001` 会话执行。
- [ ] 点击总控面板中 `claude0001` 卡片上的 **「跳转」** 按钮，确认瞬间切换到顶栏 `claude0001` 标签页。
- [ ] 手动点 `×` 关闭 `claude0001` 标签页，回到总控面板再次点击 **「跳转」**，确认自动重新打开并恢复会话上下文。

### 场景 4：多模态图片支持（新任务 + 追加引导 + 主控对话）
- [ ] 在总控输入框按 `Ctrl+V` 粘贴一张截图（或点击图片按钮上传），确认输入框下方出现图片缩略图预览并可删除。
- [ ] 带图片发送 `@claude 描述这张图片中的 UI 结构`，确认：
  - 总控群聊消息流正确展示图片缩略图；
  - `<userData>/task-console/attachments/<groupId>/` 目录生成对应图片文件；
  - 目标 Agent 标签页收到图片并能正确识别内容。
- [ ] 带图片发送 `@claude0001 参考这张图调整布局`，确认追加消息也能携带图片送达。
- [ ] 不带 `@` 直接带图片发给主控模型，确认主控模型收到图片并回复。

### 场景 5：子 Agent 提问卡片（Question Card）主控面板弹窗交互
- [ ] 触发任意子 Agent 向用户提问或请求权限审批。
- [ ] 保持停留在「总控面板」不切标签页，确认主控面板弹出原生风格提问卡片，左上角清晰标明来源（如 `claude0001 提问`）。
- [ ] 确认总控列表中该任务状态变为 **「待确认」**。
- [ ] 直接在主控面板的提问卡片中选择选项（或输入自定义答案）并点击 **提交**，确认卡片关闭、答案送达 `claude0001` 且任务恢复为 **「执行中」**。

### 场景 6：任务状态实时流转
- [ ] 观察任务卡片与顶栏标签状态点随实际运行准确流转：`执行中` →（若有提问）`待确认` → `已完成`（或失败时显示 `错误` 与错误信息）。
- [ ] 任务完成后，总控群聊流展示精简结果摘要卡片，支持展开全文与跳转查看完整 Diff/对话。

### 场景 7：重启持久化恢复
- [ ] 完全退出 Orca 桌面端并重新启动。
- [ ] 重新打开 App Rail「任务总控」，确认左侧所有集合体、各集合体历史群聊记录、图片缩略图、任务编号与状态全部完整恢复。
- [ ] 再次发送 `@claude 新任务`，确认新编号顺延（如 `claude0003`），不会与重启前的 `claude0001` 冲突。

### 场景 8：主控模型「一键合并 Worktree」与冲突询问
- [ ] 故意让 `claude0001` 和 `claude0002` 修改同一个文件的同一行并各自 commit。
- [ ] 在总控面板点击 **「合并本组 Worktree」**，确认默认新建集成分支 `merge/<集合体名>` 并由主控模型接管合并。
- [ ] 当主控模型遇到合并冲突时，确认在主控面板弹出提问卡片询问用户采用哪一方/如何合并。
- [ ] 在卡片中提交选择后，主控模型完成解冲突并汇报合并结果。

---

### 场景 9：仿「新建 bot」多配置预设与标签页中途切旗舰模型
- [ ] 点击左侧栏「新建 / 管理」，分别创建 `@claude1`（默认模型 `deepseek-v4.1-flash[1m]` + 对应网关 env）和 `@claude2`（默认模型 `glm-4.7` + 对应网关 env）。
- [ ] 在总控面板同时派发 `@claude1 任务A` 与 `@claude2 任务B`，确认分别生成 `claude1-0001` 与 `claude2-0001` 标签页和独立 worktree，并行执行互不串台。
- [ ] 进入 `claude1-0001` 标签页，在顶部模型切换栏将模型改为旗舰模型（如 `claude-opus-4-6`）或切换到其他预设并点击「切换模型」，确认同 worktree 代码改动保留、总控面板记录切换日志，且新模型可继续处理该任务。

---

### 场景 10：三层 Markdown 提示词优先级（项目 > 控制台 > 通用）
- [ ] 在「新建 / 管理」弹窗底部编辑并保存全局通用 `GLOBAL_AGENTS.md`（例如写「默认用英文回复」）。
- [ ] 在 `@claude1` 预设里配置控制台 `.md` 路径或角色指令（例如写「默认用中文回复并加单测」），在测试项目根目录放置 `AGENTS.md`（例如写「必须执行 pnpm run tc」）。
- [ ] 派发 `@claude1` 新任务，确认系统按 `项目下 AGENTS.md > 控制台设置 .md > 全局通用 GLOBAL_AGENTS.md` 顺序叠加注入，冲突项严格以更高优先级为准。

---

### 场景 11：智能路由（`@suggest` / `@auto` 互斥指令与三态开关）
- [ ] 默认开关为「主控聊天」，输入纯文本直接与主控模型对话。
- [ ] 输入 `@suggest 优化后端 SQLite 查询性能`（或切换开关至「智能建议」），确认主控面板弹出原生 Question Card 推荐 `@claude1` 等方案，选择提交后自动建 worktree 与顶栏标签页。
- [ ] 输入 `@auto 调整前端弹窗样式`（或切换开关至「全自动路由」），确认直接路由至最匹配的智能体并自动派发。
- [ ] 同时输入 `@suggest @auto 测试互斥`，确认被拦截并提示两者不能同时使用。

---

### 场景 12：跨智能体引用（`@dsh 核对 @claude1-0001`）与右侧预览侧边栏
- [ ] 发送 `@dsh 核对一下 @claude1-0001 的改动有没有遗漏边界`，确认生成 `@dsh0001` 标签页（标记为「只读核验/评审」），但 `git worktree list` **不会**多出新的子 worktree 分支，且「合并本组 Worktree」计数不计入只读任务。
- [ ] 点击 `@dsh0001` 卡片的 **「预览」**，确认主控窗口右侧滑出详情侧边栏展示完整结论，支持在不切标签页的情况下边看边发 `@claude1-0001 结合 @dsh0001 的意见修改`。

---

## 给 `dsh` 的快捷启动提示词

可直接将下面这段话复制给 `dsh` 桌面版执行第一层验证：

> 请阅读仓库中的 `docs/task-console/DESIGN.md` 和 `docs/task-console/DSH_TEST_PLAN.md`，依次执行「第一层」里的依赖检查、TypeScript 类型检查、任务总控单元测试和变更检查命令。如遇到任何编译错误、类型不匹配或测试失败，请直接定位修复并重跑，直到全部通过后向我汇总测试报告。
