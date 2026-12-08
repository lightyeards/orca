import React, { useEffect, useState } from 'react'
import { Bot, Plus, Trash2, X } from 'lucide-react'
import type {
  TaskConsoleAgentProfile,
  TaskConsoleEffortLevel,
  TaskConsolePermissionMode
} from '../../../../shared/task-console/task-console-types'
import { DEFAULT_CONSOLE_AGENTS } from './task-console-dispatcher'
import { useTaskConsoleStore } from './task-console-store'

const EFFORT_OPTIONS: { value: TaskConsoleEffortLevel; label: string }[] = [
  { value: 'low', label: '低' },
  { value: 'medium', label: '中' },
  { value: 'high', label: '高' },
  { value: 'max', label: 'Max' }
]

const PERMISSION_OPTIONS: { value: TaskConsolePermissionMode; label: string }[] = [
  { value: 'default', label: '与聊天相同' },
  { value: 'auto', label: '自动批准常规操作' },
  { value: 'full', label: '完全访问' }
]

const AVATAR_PRESETS = ['🤖', '🐳', '⚡', '🧠', '🦊', '🦉', '🛠️', '🔬']

/**
 * Bot-style Agent Profile creation & management modal (inspired by Orca's New Bot dialog).
 * Lets users create multiple profiles on the same CLI (e.g. `claude1` -> DeepSeek, `claude2` -> GLM)
 * with isolated process-level env overrides (compatible with CC Switch configs).
 */
export function TaskConsoleProfileModal({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}): React.JSX.Element | null {
  const profiles = useTaskConsoleStore((s) => s.profiles)
  const loadProfiles = useTaskConsoleStore((s) => s.loadProfiles)
  const routingConfig = useTaskConsoleStore((s) => s.routingConfig)
  const saveRoutingConfig = useTaskConsoleStore((s) => s.saveRoutingConfig)

  const [avatar, setAvatar] = useState('🤖')
  const [handle, setHandle] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [systemPrompt, setSystemPrompt] = useState('')
  const [baseAgent, setBaseAgent] = useState<string>('claude')
  const [defaultModel, setDefaultModel] = useState('deepseek-v4.1-flash[1m]')
  const [effort, setEffort] = useState<TaskConsoleEffortLevel>('high')
  const [permissionMode, setPermissionMode] = useState<TaskConsolePermissionMode>('default')
  const [baseUrl, setBaseUrl] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [configDir, setConfigDir] = useState('')
  const [promptMdPath, setPromptMdPath] = useState('')
  const [globalPromptContent, setGlobalPromptContent] = useState('')
  const [globalPromptPath, setGlobalPromptPath] = useState('')
  const [suggestAgent, setSuggestAgent] = useState(routingConfig.suggestAgent)
  const [suggestModel, setSuggestModel] = useState(routingConfig.suggestModel)
  const [autoAgent, setAutoAgent] = useState(routingConfig.autoAgent)
  const [autoModel, setAutoModel] = useState(routingConfig.autoModel)
  const [savingRouting, setSavingRouting] = useState(false)
  const [savingGlobal, setSavingGlobal] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open || !window.api?.taskConsole) {
      return
    }
    void window.api.taskConsole.getGlobalPrompt().then((cfg) => {
      setGlobalPromptPath(cfg.globalPromptMdPath)
      setGlobalPromptContent(cfg.globalPromptContent)
    })
    void window.api.taskConsole.getRoutingConfig().then((rc) => {
      setSuggestAgent(rc.suggestAgent)
      setSuggestModel(rc.suggestModel)
      setAutoAgent(rc.autoAgent)
      setAutoModel(rc.autoModel)
    })
  }, [open])

  if (!open) {
    return null
  }

  const handleSave = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const api = window.api?.taskConsole
    if (!api || !handle.trim()) {
      return
    }
    setSaving(true)
    try {
      const envOverrides: Record<string, string> = {}
      if (baseUrl.trim()) {
        envOverrides.ANTHROPIC_BASE_URL = baseUrl.trim()
      }
      if (apiKey.trim()) {
        envOverrides.ANTHROPIC_API_KEY = apiKey.trim()
      }
      if (defaultModel.trim() && baseAgent === 'claude') {
        envOverrides.ANTHROPIC_MODEL = defaultModel.trim()
        envOverrides.CLAUDE_CODE_SUBAGENT_MODEL = defaultModel.trim()
      }
      if (configDir.trim()) {
        envOverrides.CLAUDE_CONFIG_DIR = configDir.trim()
      }

      await api.createProfile({
        handle: handle.trim(),
        displayName: displayName.trim() || handle.trim(),
        avatar,
        systemPrompt: systemPrompt.trim(),
        promptMdPath: promptMdPath.trim() || null,
        baseAgent,
        defaultModel: defaultModel.trim(),
        effort,
        permissionMode,
        envOverrides
      })
      setHandle('')
      setDisplayName('')
      setSystemPrompt('')
      setBaseUrl('')
      setApiKey('')
      setConfigDir('')
      setPromptMdPath('')
      await loadProfiles()
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (profile: TaskConsoleAgentProfile): Promise<void> => {
    const api = window.api?.taskConsole
    if (!api) {
      return
    }
    await api.deleteProfile({ profileId: profile.id })
    await loadProfiles()
  }

  return (
    <div
      data-testid="task-console-profile-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Bot className="size-4 text-primary" />
            <h3 className="text-sm font-semibold text-foreground">
              新建自定义智能体（支持同 CLI 多模型 / CC Switch 配置）
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <form onSubmit={(e) => void handleSave(e)} className="space-y-4 text-xs">
            {/* Avatar + Name + @handle row */}
            <div className="flex items-start gap-3">
              <div className="flex flex-col gap-1">
                <span className="text-[11px] text-muted-foreground">头像</span>
                <div className="flex flex-wrap gap-1">
                  {AVATAR_PRESETS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => setAvatar(emoji)}
                      className={`flex size-7 items-center justify-center rounded-md border text-sm ${
                        avatar === emoji
                          ? 'border-primary bg-primary/10'
                          : 'border-border bg-muted/40 hover:bg-accent'
                      }`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid flex-1 grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-muted-foreground">@ 呼出标识（必填）</span>
                  <input
                    data-testid="profile-handle-input"
                    type="text"
                    required
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    placeholder="如 claude1 / claude2"
                    className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-primary"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-muted-foreground">显示名称</span>
                  <input
                    data-testid="profile-name-input"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="如 Claude1 (DeepSeek)"
                    className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-primary"
                  />
                </label>
              </div>
            </div>

            {/* Precedence notice + Console .md file path + inline system prompt */}
            <div className="rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-[11px] text-foreground">
              提示词生效优先级：<strong>项目下 AGENTS.md / CLAUDE.md</strong> &gt;{' '}
              <strong>控制台/智能体设置 .md</strong> &gt; <strong>全局通用 GLOBAL_AGENTS.md</strong>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-muted-foreground">
                控制台规范 .md 文件路径（可选，优先级 2）
              </span>
              <input
                data-testid="profile-prompt-md-path-input"
                type="text"
                value={promptMdPath}
                onChange={(e) => setPromptMdPath(e.target.value)}
                placeholder="如 C:/prompts/backend-agent.md（留空则仅使用下方指令）"
                className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-muted-foreground">
                角色与默认指令（可选，优先级 2，派发给该智能体时自动附带）
              </span>
              <textarea
                rows={3}
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                placeholder="例如：负责后端 API 与单元测试，改动后必须运行测试并做清晰 commit。"
                className="w-full rounded-lg border border-border bg-background p-2.5 text-xs outline-none focus:border-primary"
              />
            </label>

            {/* Agent + Model + Effort + Permission */}
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-muted-foreground">底层智能体</span>
                <select
                  data-testid="profile-base-agent-select"
                  value={baseAgent}
                  onChange={(e) => setBaseAgent(e.target.value)}
                  className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs outline-none"
                >
                  {DEFAULT_CONSOLE_AGENTS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-muted-foreground">默认模型 ID</span>
                <input
                  data-testid="profile-model-input"
                  type="text"
                  value={defaultModel}
                  onChange={(e) => setDefaultModel(e.target.value)}
                  placeholder="如 deepseek-v4.1-flash[1m] / glm-4.7"
                  className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-primary"
                />
              </label>
              <div className="flex flex-col gap-1">
                <span className="text-[11px] text-muted-foreground">推理档位</span>
                <div className="flex gap-1">
                  {EFFORT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setEffort(opt.value)}
                      className={`flex-1 rounded-md border py-1 text-center text-xs ${
                        effort === opt.value
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-muted-foreground hover:bg-accent'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-muted-foreground">权限</span>
                <select
                  value={permissionMode}
                  onChange={(e) => setPermissionMode(e.target.value as TaskConsolePermissionMode)}
                  className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs outline-none"
                >
                  {PERMISSION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Process-isolated CC Switch / API Gateway overrides */}
            <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3">
              <div className="text-[11px] font-medium text-foreground">
                独立环境变量覆盖（进程级隔离，不改动全局 ~/.claude/settings.json）
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  data-testid="profile-base-url-input"
                  type="text"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="ANTHROPIC_BASE_URL（可选）"
                  className="rounded-md border border-border bg-background px-2 py-1.5 text-xs outline-none focus:border-primary"
                />
                <input
                  data-testid="profile-api-key-input"
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="ANTHROPIC_API_KEY（可选）"
                  className="rounded-md border border-border bg-background px-2 py-1.5 text-xs outline-none focus:border-primary"
                />
              </div>
              <input
                type="text"
                value={configDir}
                onChange={(e) => setConfigDir(e.target.value)}
                placeholder="CLAUDE_CONFIG_DIR（可选，如需完全隔离不同 MCP/配置目录）"
                className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs outline-none focus:border-primary"
              />
            </div>

            <div className="flex justify-end">
              <button
                data-testid="profile-save-btn"
                type="submit"
                disabled={saving || !handle.trim()}
                className="flex items-center gap-1 rounded-md bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40"
              >
                <Plus className="size-3.5" />
                <span>{saving ? '保存中...' : '创建并加入总控台'}</span>
              </button>
            </div>
          </form>

          {/* Separate model configuration for @suggest (flagship) vs @auto (fast/cheap) */}
          <div
            data-testid="routing-model-config-section"
            className="mt-5 space-y-2.5 border-t border-border pt-4 text-xs"
          >
            <div className="font-medium text-foreground">
              智能路由模型独立配置（@suggest 建议 vs @auto 全自动）
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5 rounded-lg border border-border bg-muted/20 p-2.5">
                <div className="text-[11px] font-medium text-foreground">
                  @suggest 智能建议（推荐用旗舰模型）
                </div>
                <select
                  data-testid="routing-suggest-agent-select"
                  value={suggestAgent}
                  onChange={(e) => setSuggestAgent(e.target.value)}
                  className="w-full rounded border border-border bg-background px-2 py-1 text-xs outline-none"
                >
                  <option value="master">跟随当前集合体主控模型</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.handle}>
                      {p.avatar} @{p.handle} ({p.defaultModel})
                    </option>
                  ))}
                  {DEFAULT_CONSOLE_AGENTS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
                <input
                  data-testid="routing-suggest-model-input"
                  type="text"
                  value={suggestModel}
                  onChange={(e) => setSuggestModel(e.target.value)}
                  placeholder="可选覆盖旗舰模型 ID（如 claude-opus-4-6）"
                  className="w-full rounded border border-border bg-background px-2 py-1 text-xs outline-none focus:border-primary"
                />
              </div>

              <div className="space-y-1.5 rounded-lg border border-border bg-muted/20 p-2.5">
                <div className="text-[11px] font-medium text-foreground">
                  @auto 全自动路由（推荐用轻量快速模型）
                </div>
                <select
                  data-testid="routing-auto-agent-select"
                  value={autoAgent}
                  onChange={(e) => setAutoAgent(e.target.value)}
                  className="w-full rounded border border-border bg-background px-2 py-1 text-xs outline-none"
                >
                  <option value="local-rules">本地零 Token 规则分类（最快）</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.handle}>
                      {p.avatar} @{p.handle} ({p.defaultModel})
                    </option>
                  ))}
                  {DEFAULT_CONSOLE_AGENTS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
                <input
                  data-testid="routing-auto-model-input"
                  type="text"
                  value={autoModel}
                  onChange={(e) => setAutoModel(e.target.value)}
                  placeholder="可选覆盖轻量模型 ID（如 deepseek-v4.1-flash[1m]）"
                  className="w-full rounded border border-border bg-background px-2 py-1 text-xs outline-none focus:border-primary"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                data-testid="routing-config-save-btn"
                type="button"
                disabled={savingRouting}
                onClick={async () => {
                  setSavingRouting(true)
                  try {
                    await saveRoutingConfig({
                      suggestAgent,
                      suggestModel: suggestModel.trim(),
                      autoAgent,
                      autoModel: autoModel.trim()
                    })
                  } finally {
                    setSavingRouting(false)
                  }
                }}
                className="rounded-md border border-border bg-background px-3 py-1 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-40"
              >
                {savingRouting ? '保存中...' : '保存路由模型配置'}
              </button>
            </div>
          </div>

          {/* Tier 3: Global fallback GLOBAL_AGENTS.md editor */}
          <div className="mt-5 border-t border-border pt-4 text-xs">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="font-medium text-foreground">
                全局通用提示词（优先级 3 · 兜底 GLOBAL_AGENTS.md）
              </span>
              <span className="truncate font-mono text-[10px] text-muted-foreground">
                {globalPromptPath}
              </span>
            </div>
            <textarea
              data-testid="global-prompt-md-textarea"
              rows={3}
              value={globalPromptContent}
              onChange={(e) => setGlobalPromptContent(e.target.value)}
              placeholder="例如：所有任务默认使用中文回复；完成前先跑测试；遇到 Git 冲突时先弹提问卡片确认。"
              className="w-full rounded-lg border border-border bg-background p-2.5 text-xs outline-none focus:border-primary"
            />
            <div className="mt-1.5 flex justify-end">
              <button
                data-testid="global-prompt-save-btn"
                type="button"
                disabled={savingGlobal}
                onClick={async () => {
                  if (!window.api?.taskConsole) {
                    return
                  }
                  setSavingGlobal(true)
                  try {
                    await window.api.taskConsole.saveGlobalPrompt({ content: globalPromptContent })
                  } finally {
                    setSavingGlobal(false)
                  }
                }}
                className="rounded-md border border-border bg-background px-3 py-1 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-40"
              >
                {savingGlobal ? '保存中...' : '保存全局通用 .md'}
              </button>
            </div>
          </div>

          {/* Existing saved profiles */}
          {profiles.length > 0 ? (
            <div className="mt-5 border-t border-border pt-4">
              <div className="mb-2 text-xs font-medium text-foreground">
                已创建的自定义智能体（可在总控台直接 @ 呼出）
              </div>
              <div className="space-y-1.5">
                {profiles.map((profile) => (
                  <div
                    key={profile.id}
                    data-testid={`profile-row-${profile.handle}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="text-base">{profile.avatar}</span>
                      <span className="font-mono font-semibold text-primary">
                        @{profile.handle}
                      </span>
                      <span className="font-medium text-foreground">{profile.displayName}</span>
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        {profile.baseAgent} · {profile.defaultModel || '默认模型'}
                      </span>
                    </div>
                    <button
                      type="button"
                      title="删除预设"
                      onClick={() => void handleDelete(profile)}
                      className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
