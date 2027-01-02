import { memo, useMemo } from 'react'
import { Clock } from 'lucide-react'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { useNow } from '@/lib/window-activity/use-now'
import { formatNativeChatDuration } from '../../../../shared/native-chat/transcript/turns/native-chat-duration'
import type { TaskConsoleTask } from '../../../../shared/task-console/task-console-types'
import {
  mergeTaskConsoleTokenSamples,
  sumTaskConsoleTokenSamples
} from '../../../../shared/task-console/task-console-token-usage'
import { useTaskConsoleRunningStarts } from './task-console-execution-time'
import {
  useTaskConsoleLiveTokenSamples,
  useTaskConsoleTokenHistory
} from './use-task-console-token-usage'

export const TaskConsoleTaskMetrics = memo(function TaskConsoleTaskMetrics({
  task,
  visible
}: {
  task: TaskConsoleTask
  visible: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const runningSince = useTaskConsoleRunningStarts((state) =>
    task.sessionId ? state[task.sessionId] : undefined
  )
  const now = useNow(1000, visible && runningSince !== undefined)
  const settledMs = useMemo(
    () =>
      Object.values(task.executionTurnMs ?? {}).reduce((total, duration) => total + duration, 0),
    [task.executionTurnMs]
  )
  const elapsed = settledMs + (runningSince === undefined ? 0 : Math.max(0, now - runningSince))
  const duration =
    elapsed > 0 || runningSince !== undefined ? formatNativeChatDuration(elapsed / 1000) : '—'

  const saved = useTaskConsoleTokenHistory((state) => state[task.id]) ?? task.tokenHistory
  const live = useTaskConsoleLiveTokenSamples((state) =>
    task.sessionId ? state[task.sessionId] : undefined
  )
  const usage = useMemo(
    () => sumTaskConsoleTokenSamples(mergeTaskConsoleTokenSamples(saved?.samples, live ?? {})),
    [saved?.samples, live]
  )
  const compact = useMemo(
    () => new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }),
    [locale]
  )
  const exact = useMemo(() => new Intl.NumberFormat(locale), [locale])
  const unknown = t(
    'settings.taskConsole.tokens.unavailable',
    'The agent has not reported Token usage for this task.'
  )
  const detail = usage
    ? [
        t('settings.taskConsole.tokens.total', '{{value}} Token total', {
          value: exact.format(usage.total)
        }),
        usage.input === undefined
          ? null
          : t('settings.taskConsole.tokens.input', 'Input {{value}}', {
              value: exact.format(usage.input)
            }),
        usage.output === undefined
          ? null
          : t('settings.taskConsole.tokens.output', 'Output {{value}}', {
              value: exact.format(usage.output)
            }),
        usage.cacheRead === undefined
          ? null
          : t('settings.taskConsole.tokens.cacheRead', 'Cache read {{value}}', {
              value: exact.format(usage.cacheRead)
            }),
        usage.cacheWrite === undefined
          ? null
          : t('settings.taskConsole.tokens.cacheWrite', 'Cache write {{value}}', {
              value: exact.format(usage.cacheWrite)
            }),
        saved?.incomplete ? t('settings.taskConsole.tokens.partial', 'Incomplete') : null
      ]
        .filter(Boolean)
        .join('\n')
    : unknown

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
      <span className="flex items-center gap-1">
        <Clock aria-hidden="true" className="size-3" />
        {t('settings.taskConsole.executionTime', 'Total execution time {{duration}}', { duration })}
      </span>
      <span title={detail}>
        {t('settings.taskConsole.tokens.label', '{{value}} Token', {
          value: usage ? compact.format(usage.total) : '—'
        })}
        {usage && saved?.incomplete ? (
          <span className="ml-1 opacity-80">
            {t('settings.taskConsole.tokens.partial', 'Incomplete')}
          </span>
        ) : null}
      </span>
    </div>
  )
})
