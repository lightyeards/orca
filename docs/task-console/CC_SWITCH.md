# Task Console：直接使用 CC Switch 已保存的提供商

在运行 Orca 和 Claude CLI 的同一台电脑上，编辑 Claude Agent，选 **凭据来源 → CC Switch（直接读取提供商）**，然后选择 CC Switch 中已保存的具体提供商。不必在 CC Switch 点启用、切换当前提供商或同步，也不必运行 CC Switch 进程。只需已有可直接调用的供应商配置。

- 直接只读本机 CC Switch 的提供商数据库（默认 ~/.cc-switch/cc-switch.db）。下拉框只接收提供商 ID、名称和可选的默认模型 ID；Orca 的 Agent 预设和会话绑定只保存 ID，不保存 API Key、Token 或读取出的网关。启动时重新读取所选记录；更新密钥后重新开会话就使用新值。不同 Agent 可选择不同记录，不改变全局活跃供应商。
- 首版直读支持 Claude Code 中存有可用 API Key 或 Bearer Token 的 **Anthropic Messages** 提供商。它不会模拟 CC Switch 的协议转换、模型聚合或 OAuth。需要这些功能时，选 Orca/本机 CLI 账号，按该 CLI 的方式配置。官方订阅登录仍由原生 CLI 管理。
- 默认模型可留空，沿用该提供商保存的模型。选中的记录找不到、凭据为空、端点不安全或协议不受支持时，启动报错，不切到其它供应商。可以用“刷新提供商”重读列表。高级 CLAUDE_CONFIG_DIR 只控制 Claude 自身工作目录，不是 CC Switch 数据库的位置。
- Windows、WSL 和远程机不共享本地数据库。该直读选项当前只适用于宿主机上的 Claude CLI，暂不跨 WSL 或远程主机。Codex、OpenCode、Gemini、DSH 没有新增直接读取数据库的适配，仍使用各自 CLI/Orca 的现有账号或配置。
- 原来手填网关的旧预设不会自动迁移；改选 CC Switch 后，新保存的预设和新会话不再保存那些手填密钥，已有旧会话或备份仍可能包含历史凭据。

## Windows 验收

选择已经保存但未设为当前活跃的测试提供商，先不启动 CC Switch，开新会话验证使用了所选供应商。换用另一条记录或在 CC Switch 更新测试密钥后重新开会话，确认新值生效且没有改动 CC Switch 当前选中的供应商。不要在测试输出中记录任何真实密钥。

任务标签页内切换模型不会改变任务所属 Bot 或其新任务默认模型。跨供应商接力和验收步骤见 [Windows 测试报告](./MODEL_SWITCH_TEST_REPORT.md)。
