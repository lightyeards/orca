# Task Console：直接使用 CC Switch 已保存的提供商

在运行 Orca 和相应 CLI 的同一台电脑上，编辑 Claude 或 DeepSeek Harness（DSH）Agent，选 **凭据来源 → CC Switch（直接读取提供商）**，然后选择 CC Switch 中已保存的具体提供商。不必在 CC Switch 点启用、切换当前提供商或同步，也不必运行 CC Switch 进程。只需已有可直接调用的供应商配置。

- 直接只读本机 CC Switch 的提供商数据库（默认 ~/.cc-switch/cc-switch.db）。下拉框只接收提供商和模型元数据，不接收密钥。Orca 的 Agent 预设和会话绑定只记录供应商 ID，不复制 API Key 或 Token。启动时重新读取所选记录；更新密钥后重新开会话就使用新值。不同 Agent 可选择不同记录，不改变全局活跃供应商。
- **Claude Code**：支持存有可用 API Key 或 Bearer Token 的直连 **Anthropic Messages** 提供商。
- **DeepSeek Harness**：只列 CC Switch 的 DeepSeek Harness 分类，不读取 Claude 分类，也不用把 Desktop 的设置手动同步到 ACP。Orca 仍通过宿主机的原生 `dsh` 命令启动 ACP，为当前会话应用选中条目的直连路由。API 密钥只用于该子进程；本地的路由补丁不写密钥。没有安装 `dsh` 命令时，在 DSH Desktop 的 **Manage dsh Command…** 安装或修复，重启 Orca。配置数据库存在和命令能启动是两件事。
- 直读不模拟 CC Switch 的代理转换、模型聚合或 OAuth。官方订阅登录仍由相应的原生 CLI 管理。
- 默认模型可留空，沿用该提供商保存的模型。选中的记录找不到、凭据为空、端点不安全或协议不受支持时，启动报错，不切到其它供应商。可以用“刷新提供商”重读列表。高级 CLAUDE_CONFIG_DIR 只控制 Claude 自身工作目录，不是 CC Switch 数据库的位置。
- Windows、WSL 和远程机不共享本地数据库。该直读选项当前只适用于宿主机上的原生 Claude 或 DSH 命令，暂不跨 WSL 或远程主机。Codex、OpenCode、Gemini 仍使用各自 CLI/Orca 的账号或配置。
- 原来手填网关的旧预设不会自动迁移；改选 CC Switch 后，新保存的预设和新会话不再保存那些手填密钥，已有旧会话或备份仍可能包含历史凭据。

## Windows 验收

选择已经保存但未设为当前活跃的测试提供商，先不启动 CC Switch，开新会话验证使用了所选供应商。换用另一条记录或在 CC Switch 更新测试密钥后重新开会话，确认新值生效且没有改动 CC Switch 当前选中的供应商。不要在测试输出中记录任何真实密钥。

任务标签页内切换模型不会改变任务所属 Bot 或其新任务默认模型。跨供应商接力和验收步骤见 [Windows 测试报告](./MODEL_SWITCH_TEST_REPORT.md)。

桌面端头像、工作区同步、DSH 来源及推理档位的验收步骤见 [Windows 桌面端回归清单](./WINDOWS_DESKTOP_REGRESSION.md)。
