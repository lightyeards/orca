import type { AgentJournalQuestion } from '../agent-session/journal/agent-session-journal-types'
import type { TaskConsoleAgentProfile, TaskConsoleRouteCandidate } from './task-console-types'

const DOMAIN_HINTS: { keywords: RegExp; profileHints: RegExp; reason: string }[] = [
  {
    keywords: /(前端|ui|css|样式|页面|组件|react|vue|布局|按钮|弹窗|截图|设计)/i,
    profileHints: /(前端|ui|glm|page|react|web|css|design)/i,
    reason: '任务偏前端/界面交互，与该预设的角色或模型特长高度匹配'
  },
  {
    keywords: /(后端|api|接口|数据库|sql|sqlite|rust|ipc|服务端|性能|并发)/i,
    profileHints: /(后端|api|deepseek|rust|server|backend|db|claude1)/i,
    reason: '任务偏后端/系统与数据逻辑，与该预设的角色或高性价比模型匹配'
  },
  {
    keywords: /(测试|单测|e2e|vitest|playwright|验收|dsh|回归|校验)/i,
    profileHints: /(测试|test|qa|dsh|codex)/i,
    reason: '任务偏测试验收与自动化验证，适合由该智能体执行'
  },
  {
    keywords: /(重构|架构|复杂|疑难|冲突|合并|深度|旗舰|算法)/i,
    profileHints: /(opus|sonnet|gpt-5|codex|架构|旗舰|claude)/i,
    reason: '任务复杂度较高，适合使用强推理能力模型处理'
  }
]

/**
 * Rank configured custom Bot profiles and built-in agents for a task description.
 * Returns up to 4 candidates with the highest-scoring option marked as `recommended: true`.
 */
export function rankAgentsForTask(
  prompt: string,
  profiles: readonly TaskConsoleAgentProfile[],
  fallbackAgents: readonly string[] = ['claude', 'codex', 'dsh']
): TaskConsoleRouteCandidate[] {
  const candidates: TaskConsoleRouteCandidate[] = []
  const seen = new Set<string>()

  const matchedDomains = DOMAIN_HINTS.filter((rule) => rule.keywords.test(prompt))

  for (const profile of profiles) {
    const handle = profile.handle.toLowerCase()
    seen.add(handle)
    const corpus = `${profile.handle} ${profile.displayName} ${profile.systemPrompt} ${profile.defaultModel} ${profile.baseAgent}`
    let score = 20
    const reasons: string[] = []

    for (const domain of matchedDomains) {
      if (domain.profileHints.test(corpus)) {
        score += 35
        reasons.push(domain.reason)
      }
    }

    if (profile.systemPrompt.trim().length > 0) {
      score += 5
    }

    candidates.push({
      handle,
      displayName: `${profile.avatar} @${profile.handle} (${profile.displayName})`,
      baseAgent: profile.baseAgent,
      model: profile.defaultModel || '默认模型',
      score,
      reason:
        reasons[0] ??
        `自定义预设（${profile.baseAgent} · ${profile.defaultModel || '默认模型'}），可独立 worktree 执行`,
      recommended: false
    })
  }

  for (const agent of fallbackAgents) {
    const handle = agent.toLowerCase()
    if (seen.has(handle)) {
      continue
    }
    seen.add(handle)
    let score = 10
    const reasons: string[] = []
    for (const domain of matchedDomains) {
      if (domain.profileHints.test(handle)) {
        score += 25
        reasons.push(domain.reason)
      }
    }
    candidates.push({
      handle,
      displayName: `@${handle}`,
      baseAgent: handle,
      model: '默认模型',
      score,
      reason: reasons[0] ?? `内置 ${handle} 智能体，独立 worktree 并行执行`,
      recommended: false
    })
  }

  candidates.sort((a, b) => b.score - a.score)
  const top = candidates.slice(0, 4)
  if (top.length > 0) {
    top[0] = { ...top[0], recommended: true }
  }
  return top
}

/**
 * Convert ranked route candidates into an Orca native `AgentJournalQuestion`
 * so the Master Console can render the exact native Question Card for user confirmation.
 */
export function buildRouteSuggestionQuestion(
  prompt: string,
  candidates: readonly TaskConsoleRouteCandidate[]
): AgentJournalQuestion {
  const shortPrompt = prompt.replace(/\s+/g, ' ').trim().slice(0, 60)
  return {
    id: `tc_route_q_${Date.now()}`,
    header: '智能路由建议',
    question: `为任务「${shortPrompt || '新任务'}」选择要派发的智能体：`,
    multiSelect: false,
    options: candidates.map((c) => ({
      id: c.handle,
      label: c.recommended ? `${c.displayName}（推荐）` : c.displayName,
      description: `${c.reason} · 模型：${c.model}`
    }))
  }
}
