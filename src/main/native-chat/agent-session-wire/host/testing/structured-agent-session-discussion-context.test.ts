import { expect, it } from 'vitest'
import { createQueuedMessageTestRig } from './structured-agent-session-queued-message-rig.test-fixture'
import { eventually } from './structured-agent-session-queued-message-rig-provider.test-fixture'

it('keeps an existing discussion out of a blank provider context after losing its live child', async () => {
  const sessionId = 'tc-env-tc-review-discussion-00000001000240038004000000000005'
  const rig = await createQueuedMessageTestRig({ sessionId, linksOnOpen: true, restartable: true })
  try {
    const first = await rig.workingSend()
    await rig.settleAccepted(first, 'discussion-first')
    expect(await rig.submission(first)).toMatchObject({ dispatchState: 'accepted' })
    await rig.crashRestartHostFromDisk()
    const next = rig.send('follow up after the owner was lost')
    expect(await next.result).toMatchObject({ ok: true })
    await eventually(async () => {
      expect(await rig.drafts()).toContainEqual({ messageId: next.id, state: 'returned' })
    })
    expect(rig.dispatch.mock.calls).toHaveLength(1)
  } finally {
    await rig.dispose()
  }
})
