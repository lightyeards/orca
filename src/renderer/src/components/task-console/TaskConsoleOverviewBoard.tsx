import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { RefreshCw, Network, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import type { TaskConsoleGroupDetail } from '../../../../shared/task-console/task-console-types'
import { TaskConsoleOverviewSummaryCard } from './TaskConsoleOverviewSummaryCard'
import { TaskConsoleOverviewTasks } from './TaskConsoleOverviewTasks'
import {
  buildOverviewOptions,
  computeOverviewDigest,
  parsePersistedOverviewSnapshot,
  resolveDefaultOverviewSelection,
  summarizeOverviewStats,
  type TaskConsoleOverviewSnapshot
} from './task-console-overview-board'
import { generateTaskConsoleOverview } from './task-console-overview-runner'
import { MASTER_TAB_ID, useTaskConsoleStore } from './task-console-store'

async function persistOverviewWorkflow(
  groupId: string,
  expectedRevision: number,
  snapshot: TaskConsoleOverviewSnapshot
): Promise<number> {
  const api = window.api?.taskConsole
  if (!api) {
    return expectedRevision
  }
  try {
    const saved = await api.saveWorkflow({
      groupId,
      kind: 'overview',
      expectedRevision,
      value: snapshot
    })
    return saved.revision
  } catch {
    const latest = await api.getWorkflow({ groupId, kind: 'overview' }).catch(() => null)
    const saved = await api.saveWorkflow({
      groupId,
      kind: 'overview',
      expectedRevision: latest?.revision ?? 0,
      value: snapshot
    })
    return saved.revision
  }
}

export function TaskConsoleOverviewBoard({
  detail,
  visible
}: {
  detail: TaskConsoleGroupDetail
  visible: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const setActiveConsoleTabId = useTaskConsoleStore((s) => s.setActiveConsoleTabId)
  const profiles = useTaskConsoleStore((s) => s.profiles)
  const routingConfig = useTaskConsoleStore((s) => s.routingConfig)
  const saveRoutingConfig = useTaskConsoleStore((s) => s.saveRoutingConfig)
  const openAndFocusTaskTab = useTaskConsoleStore((s) => s.openAndFocusTaskTab)

  const [snapshot, setSnapshot] = useState<TaskConsoleOverviewSnapshot | null>(null)
  const [loadedGroupId, setLoadedGroupId] = useState<string | null>(null)
  const [manualSelectionId, setManualSelectionId] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const revisionRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const detailRef = useRef(detail)
  useLayoutEffect(() => {
    detailRef.current = detail
  }, [detail])

  const options = useMemo(
    () =>
      buildOverviewOptions(profiles, {
        defaultModel: t('settings.taskConsole.overview.defaultModel', 'Default model'),
        localModel: t('settings.taskConsole.overview.localModel', 'Local default model')
      }),
    [profiles, t]
  )
  const defaultSelectionId = useMemo(
    () =>
      resolveDefaultOverviewSelection({
        options,
        routingConfig,
        profiles,
        masterAgent: detail.group.masterAgent
      }),
    [detail.group.masterAgent, options, profiles, routingConfig]
  )
  const selectedId =
    manualSelectionId && options.some((option) => option.id === manualSelectionId)
      ? manualSelectionId
      : defaultSelectionId
  const selectedOption = useMemo(
    () => options.find((option) => option.id === selectedId) ?? options[0],
    [options, selectedId]
  )
  const isDefaultChecked = Boolean(
    routingConfig.overviewProfileId && routingConfig.overviewProfileId === selectedId
  )
  const autoRefresh = routingConfig.overviewAutoRefresh === true

  const stats = useMemo(() => summarizeOverviewStats(detail.tasks), [detail.tasks])
  const currentDigest = useMemo(() => computeOverviewDigest(detail), [detail])
  const isStale = Boolean(snapshot && snapshot.sourceDigest !== currentDigest)

  useEffect(() => {
    let active = true
    abortRef.current?.abort()
    abortRef.current = null
    setGenerating(false)
    setError(null)
    setSnapshot(null)
    setLoadedGroupId(null)
    revisionRef.current = 0
    const api = window.api?.taskConsole
    if (!api) {
      setLoadedGroupId(detail.group.id)
      return () => {
        active = false
      }
    }
    void api
      .getWorkflow({ groupId: detail.group.id, kind: 'overview' })
      .then((record) => {
        if (!active) {
          return
        }
        revisionRef.current = record?.revision ?? 0
        setSnapshot(parsePersistedOverviewSnapshot(record?.value))
        setLoadedGroupId(detail.group.id)
      })
      .catch(() => {
        if (active) {
          setLoadedGroupId(detail.group.id)
        }
      })
    return () => {
      active = false
      abortRef.current?.abort()
      abortRef.current = null
    }
  }, [detail.group.id])

  const runSummary = useCallback(async () => {
    if (!selectedOption || abortRef.current) {
      return
    }
    const groupId = detailRef.current.group.id
    const controller = new AbortController()
    abortRef.current = controller
    setGenerating(true)
    setError(null)
    try {
      const next = await generateTaskConsoleOverview({
        detail: detailRef.current,
        option: selectedOption,
        signal: controller.signal
      })
      if (!controller.signal.aborted && detailRef.current.group.id === groupId) {
        setSnapshot(next)
        revisionRef.current = await persistOverviewWorkflow(groupId, revisionRef.current, next)
      }
    } catch (reason) {
      if (!controller.signal.aborted && detailRef.current.group.id === groupId) {
        setError(reason instanceof Error ? reason.message : String(reason))
      }
    }
    if (abortRef.current === controller) {
      abortRef.current = null
      setGenerating(false)
    }
  }, [selectedOption])

  const prevRunningRef = useRef<{ groupId: string; running: boolean }>({
    groupId: detail.group.id,
    running: stats.counts.running > 0
  })

  useEffect(() => {
    const runningNow = stats.counts.running > 0
    const prev = prevRunningRef.current
    prevRunningRef.current = { groupId: detail.group.id, running: runningNow }
    if (
      prev.groupId === detail.group.id &&
      prev.running &&
      !runningNow &&
      autoRefresh &&
      loadedGroupId === detail.group.id &&
      !generating &&
      snapshot?.sourceDigest !== currentDigest
    ) {
      void runSummary()
    }
  }, [
    autoRefresh,
    currentDigest,
    detail.group.id,
    generating,
    loadedGroupId,
    runSummary,
    snapshot?.sourceDigest,
    stats.counts.running
  ])

  return (
    <div
      data-testid="task-console-overview-board"
      className="scrollbar-sleek flex h-full min-h-0 flex-1 flex-col overflow-y-auto"
    >
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background/95 px-4 py-2.5 backdrop-blur-xs">
        <div className="flex min-w-0 items-center gap-2">
          <Network className="size-4 shrink-0 text-primary" />
          <h2 className="truncate text-sm font-semibold">
            {t('settings.taskConsole.overview.map', 'Task map')}
          </h2>
          {isStale ? (
            <span className="rounded-full bg-status-warning-background px-2 py-0.5 text-[11px] font-medium text-status-warning-text ring-1 ring-status-warning-border">
              {t('settings.taskConsole.overview.stale', 'Tasks changed. Refresh the summary.')}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={selectedId} onValueChange={setManualSelectionId} disabled={generating}>
            <SelectTrigger
              size="sm"
              aria-label={t('settings.taskConsole.overview.modelSelect', 'Select summary model')}
              className="h-7 max-w-64 text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {options.map((option) => (
                <SelectItem key={option.id} value={option.id} className="text-xs">
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground select-none">
            <input
              type="checkbox"
              data-testid="overview-default-model-checkbox"
              checked={isDefaultChecked}
              disabled={generating}
              onChange={(event) => {
                void saveRoutingConfig({
                  overviewProfileId: event.target.checked ? selectedId : null
                })
              }}
              className="size-3.5 rounded border-border accent-primary"
            />
            {t('settings.taskConsole.overview.setDefault', 'Set as default')}
          </label>

          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground select-none">
            <input
              type="checkbox"
              data-testid="overview-auto-refresh-checkbox"
              checked={autoRefresh}
              onChange={(event) => {
                void saveRoutingConfig({ overviewAutoRefresh: event.target.checked })
              }}
              className="size-3.5 rounded border-border accent-primary"
            />
            {t('settings.taskConsole.overview.autoRefresh', 'Refresh when all tasks finish')}
          </label>

          {generating ? (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => abortRef.current?.abort()}
              className="h-7 gap-1 px-2.5 text-xs"
            >
              <Square className="size-3" />
              {t('settings.taskConsole.overview.stop', 'Stop')}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              data-testid="overview-refresh-btn"
              onClick={() => void runSummary()}
              disabled={!selectedOption}
              className="h-7 gap-1.5 px-2.5 text-xs"
            >
              <RefreshCw className="size-3" />
              {snapshot
                ? t('settings.taskConsole.overview.refresh', 'Refresh AI summary')
                : t('settings.taskConsole.overview.generate', 'Generate AI summary')}
            </Button>
          )}
        </div>
      </div>

      <TaskConsoleOverviewTasks
        title={detail.group.title}
        onOpenMaster={() => setActiveConsoleTabId(MASTER_TAB_ID)}
        tasks={detail.tasks}
        profiles={profiles}
        stats={stats}
        visible={visible}
        onOpenTask={openAndFocusTaskTab}
      >
        <TaskConsoleOverviewSummaryCard
          snapshot={snapshot}
          generating={generating}
          error={error}
          activeModelLabel={selectedOption?.label}
        />
      </TaskConsoleOverviewTasks>
    </div>
  )
}
