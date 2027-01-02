import { expect, it } from 'vitest'
import {
  createQueuedMessageTestRig,
  QUEUED_RIG_CALLER
} from './structured-agent-session-queued-message-rig.test-fixture'
import { eventually } from './structured-agent-session-queued-message-rig-provider.test-fixture'
import { createTestParams } from './structured-agent-session-create.test-fixture'
import { HOST_TEST_NOW } from './structured-agent-session-host-test-data.test-fixture'

it('starts a new discussion when its queued first prompt has already updated the saved status', async () => {
  const sessionId = 'tc-env-tc-review-discussion-00000001000240038004000000000006'
  const rig = await createQueuedMessageTestRig({ linksOnOpen: true, restartable: true })
  try {
    expect(
      await rig.host.create(QUEUED_RIG_CALLER, createTestParams(undefined, {}, sessionId))
    ).toMatchObject({ ok: true })
    await rig.store.updateRecord(sessionId, {
      kind: 'last-turn',
      lastTurn: { state: 'open', at: HOST_TEST_NOW, prompt: 'first discussion prompt' }
    })
    expect(rig.store.getRecord(sessionId)?.providerHandleChain).toHaveLength(0)
    const first = rig.send('first discussion prompt', undefined, { sessionId })
    expect(await first.result).toMatchObject({ ok: true })
    await eventually(() => expect(rig.dispatch).toHaveBeenCalledTimes(1))
  } finally {
    await rig.dispose()
  }
})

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
