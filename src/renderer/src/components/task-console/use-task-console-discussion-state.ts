import { useCallback, useEffect, useRef, useState } from 'react'
import {
  readDiscussionState,
  saveDiscussionState,
  type DiscussionState
} from './task-console-discussion-state'

export function useTaskConsoleDiscussionState(groupId: string) {
  const [state, setState] = useState<DiscussionState | null>(null)
  const [persistenceError, setPersistenceError] = useState('')
  const staged = useRef<DiscussionState | null>(null)
  const saved = useRef<DiscussionState | null>(null)
  const revision = useRef(0)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const blocked = useRef(false)
  const alive = useRef(true)
  const groupHasLoaded = useRef(false)

  const flush = useCallback((): Promise<void> => {
    clearTimeout(timer.current)
    const writing = queue.current
      .catch(() => {})
      .then(async () => {
        const next = staged.current
        if (blocked.current) {
          throw new Error('讨论记录未保存。请重新加载后检查当前版本。')
        }
        if (!next || saved.current === next) {
          return
        }
        try {
          revision.current = await saveDiscussionState(groupId, revision.current, next)
          saved.current = next
        } catch (reason) {
          blocked.current = true
          if (alive.current) {
            setPersistenceError(String(reason))
          }
          throw reason
        }
      })
    queue.current = writing
    return writing
  }, [groupId])

  const reload = useCallback(async () => {
    await queue.current.catch(() => {})
    const read = await readDiscussionState(groupId)
    if (alive.current) {
      revision.current = read.revision
      staged.current = read.state
      saved.current = read.state
      blocked.current = false
      setState(read.state)
      setPersistenceError('')
    }
  }, [groupId])

  useEffect(() => {
    alive.current = true
    if (!groupHasLoaded.current) {
      groupHasLoaded.current = true
      void reload().catch((reason: unknown) => {
        groupHasLoaded.current = false
        if (alive.current) {
          setPersistenceError(String(reason))
        }
      })
    }
    return () => {
      alive.current = false
      void flush().catch(() => {})
    }
  }, [flush, reload])

  const stage = useCallback(
    (change: (state: DiscussionState) => DiscussionState) => {
      const current = staged.current
      if (!current || blocked.current) {
        throw new Error('讨论记录未就绪，未执行请求。')
      }
      const next = change(current)
      staged.current = next
      if (alive.current) {
        setState(next)
      }
      clearTimeout(timer.current)
      timer.current = setTimeout(() => void flush().catch(() => {}), 350)
      return next
    },
    [flush]
  )

  return { state, stage, flush, reload, persistenceError }
}
