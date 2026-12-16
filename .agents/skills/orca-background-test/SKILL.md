---
name: orca-background-test
description: Orca 项目专用的 Windows Electron 后台界面测试。用户要求实测 Orca、验收安装版或本地构建、点击验证交互、回归任务总控台、排查界面行为时使用。用 Playwright CDP 操作隔离的隐藏窗口，保持日常桌面和用户配置不受干扰。纯单元测试、静态检查和只打包无需启动客户端。
---

# Orca 后台验收

从包含 package.json 和 tests/e2e 的 Orca 源码根目录执行。外层工作区先进入 orca。使用仓库依赖和 Node 24，核对实际 node 路径与版本。所有测试命令设置 ORCA_BACKGROUND_LAUNCH=1。

新电脑上直接在 Codex 中打开检出的 Orca 仓库根目录。使用仓库指定的 pnpm 版本运行 `pnpm install --frozen-lockfile` 安装开发依赖。无需全局安装技能或下载 Chromium。桌面应用需包含要验证的功能，脚本不会自动构建或安装应用。

## 开始测试

在 PowerShell 中运行下面的默认冒烟测试，验证任务总控台能打开新建集合体表单。

```powershell
$env:ORCA_BACKGROUND_LAUNCH = '1'
$runner = '.agents/skills/orca-background-test/scripts/run.mjs'
node $runner
```

验证子仓库识别、一键切换和集合体保存时，运行内置场景。

```powershell
node $runner --scenario .agents/skills/orca-background-test/scripts/nested.mjs
```

默认目标为当前用户安装的 Orca.exe。验证新代码时先确认目标包含改动，必要时重新构建并用 --exe 指向 win-unpacked 下的 Orca.exe。测试本身无需安装、退出正在使用的客户端或改动正式配置。只使用本项目明确支持后台启动和 E2E 隔离的可信构建。启动策略变更后先重新构建。

## 针对具体需求

- 先阅读相关组件和现有 tests/e2e 用例。按请求选择最小场景。其他功能可在临时目录编写 .mjs 文件，用 --scenario 传入绝对路径。仅运行自己编写或审阅过的可信场景。
- 入口为默认导出的异步函数，接收 page、workspace、viewport、signal、env。page 是 Playwright 页面，workspace 是一次性目录，env 供测试子进程使用，避免输出其中的凭据。默认视口 1440×960，可用 --width 和 --height 指定。参照 scripts/smoke.mjs 和 scripts/nested.mjs。
- 使用测试数据预置状态，通过真实控件触发行为，再检查界面和持久化结果。区分真实目录只读探测、临时仓库点击、实际智能体调用。未经授权不发消息、不派发付费任务、不修改真实项目。返回简短可序列化的结果。断言失败直接抛错。
- 仅连接本次创建的临时配置中的随机回环 CDP 端口。禁止使用用户已有的调试端口、真实配置、系统鼠标键盘或剪贴板。禁止显示、激活、置前窗口。避免触发原生对话框、系统通知和外部链接。需要验证原生焦点或可见窗口时，使用隔离桌面或 CI。
- 截图只在项目允许的开发构建及模拟数据下通过隐藏渲染器采集。安装版默认输出文本结果。不得录制用户桌面。
- 启动失败、超时或弹窗拦截时，先检查构建、选择器和引导页。只处理已知测试引导，不强制点击穿透，不转前台重试。脚本在结束时清理临时实例、守护进程和目录。异常中断后只处理已确认属于本次临时目录的资源，禁止按进程名全局结束 Orca。
- 报告实际目标、场景、结果、未覆盖项和清理异常。默认冒烟通过仅证明表单能打开。
