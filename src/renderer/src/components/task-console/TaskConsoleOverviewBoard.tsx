import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Hexagon, Network, RefreshCw, SlidersHorizontal, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { TaskConsoleGroupDetail } from '../../../../shared/task-console/task-console-types'
import { TaskConsoleOverviewConfigDialog } from './TaskConsoleOverviewConfigDialog'
import { TaskConsoleOverviewSummaryCard } from './TaskConsoleOverviewSummaryCard'
import { TaskConsoleOverviewTasks } from './TaskConsoleOverviewTasks'
import { TaskConsoleSwarmView } from './TaskConsoleSwarmView'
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

  const [viewMode, setViewMode] = useState<'swarm' | 'map'>('swarm')
  const [snapshot, setSnapshot] = useState<TaskConsoleOverviewSnapshot | null>(null)
  const [loadedGroupId, setLoadedGroupId] = useState<string | null>(null)
  const [manualSelectionId, setManualSelectionId] = useState<string | null>(null)
  const [configOpen, setConfigOpen] = useState(false)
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
  const autoRefresh = routingConfig.overviewAutoRefresh === true
  const customPrompt = routingConfig.overviewSummaryPrompt ?? null
  const hasCustomConfig = Boolean(customPrompt?.trim() || autoRefresh)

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
        customPrompt,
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
  }, [customPrompt, selectedOption])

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
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
    >
      <div className="z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-background/95 px-4 py-2 backdrop-blur-xs">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            role="tablist"
            aria-label={t('settings.taskConsole.overview.tab', 'Overview')}
            className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'swarm'}
              data-testid="overview-mode-swarm"
              onClick={() => setViewMode('swarm')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                viewMode === 'swarm'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Hexagon className="size-3.5" aria-hidden="true" />
              <span>{t('settings.taskConsole.overview.modeSwarm', 'Collaboration')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'map'}
              data-testid="overview-mode-map"
              onClick={() => setViewMode('map')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                viewMode === 'map'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Network className="size-3.5" aria-hidden="true" />
              <span>{t('settings.taskConsole.overview.modeMap', 'Task map')}</span>
            </button>
          </div>
          {viewMode === 'map' && isStale ? (
            <span className="rounded-full bg-status-warning-background px-2 py-0.5 text-[11px] font-medium text-status-warning-text ring-1 ring-status-warning-border">
              {t('settings.taskConsole.overview.stale', 'Tasks changed. Refresh the summary.')}
            </span>
          ) : null}
        </div>

        {viewMode === 'map' ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="overview-config-btn"
              title={
                selectedOption
                  ? `${t('settings.taskConsole.overview.configButton', 'Summary config')} · ${selectedOption.label}`
                  : t('settings.taskConsole.overview.configButton', 'Summary config')
              }
              onClick={() => setConfigOpen(true)}
            >
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              <span>{t('settings.taskConsole.overview.configButton', 'Summary config')}</span>
              {hasCustomConfig ? (
                <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
              ) : null}
            </Button>

            {generating ? (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => abortRef.current?.abort()}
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
              >
                <RefreshCw className="size-3" />
                {snapshot
                  ? t('settings.taskConsole.overview.refresh', 'Refresh AI summary')
                  : t('settings.taskConsole.overview.generate', 'Generate AI summary')}
              </Button>
            )}
          </div>
        ) : null}
      </div>

      {viewMode === 'swarm' ? (
        <TaskConsoleSwarmView detail={detail} visible={visible} />
      ) : (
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
      )}

      {configOpen ? (
        <TaskConsoleOverviewConfigDialog
          open={configOpen}
          onOpenChange={setConfigOpen}
          options={options}
          selectedId={selectedId}
          routingConfig={routingConfig}
          generating={generating}
          onSelectModel={setManualSelectionId}
          onSaveConfig={saveRoutingConfig}
        />
      ) : null}
    </div>
  )
}
