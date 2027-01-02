import { z } from 'zod'
import type { DiscussionState } from './task-console-discussion-state'
import { matchesDiscussionSessionOperation } from './task-console-session-operation'

const accessMode = z.enum(['look-around', 'reply-only', 'ask', 'full-access'])

const route = z.object({
  profileId: z.string(),
  baseAgent: z.string(),
  model: z.string().nullable(),
  effort: z.string().nullish(),
  accessMode: accessMode.optional(),
  revision: z.string()
})

const fork = z.object({
  sourceTitle: z.string(),
  sourceTopicId: z.string(),
  anchorId: z.string(),
  route,
  messages: z.array(
    z.object({
      id: z.string(),
      role: z.enum(['user', 'assistant']),
      text: z.string(),
      sameSession: z.boolean()
    })
  ),
  carryContext: z.boolean()
})
const epoch = z
  .object({
    id: z.string(),
    route,
    sessionId: z.string().nullable(),
    started: z.boolean().optional()
  })
  .refine(
    (entry) =>
      entry.sessionId === null || matchesDiscussionSessionOperation(entry.sessionId, entry.id)
  )

const proposal = z.object({
  context: z.string(),
  modelViews: z.string(),
  sourceIds: z.array(z.string()),
  processedSourceIds: z.array(z.string()),
  originalTokens: z.number(),
  distilledTokens: z.number(),
  budgetWarning: z.boolean(),
  profileId: z.string(),
  prepRoute: route.optional(),
  model: z.string(),
  harness: z.string(),
  usedModel: z.boolean(),
  sourceWarning: z.string(),
  redacted: z.boolean()
})

const topic = z
  .object({
    id: z.string(),
    title: z.string(),
    fork: fork.optional(),
    draft: z.string(),
    attachments: z.array(
      z.object({
        id: z.string(),
        fileName: z.string(),
        mimeType: z.string(),
        localPath: z.string(),
        previewDataUrl: z.string().optional(),
        sizeBytes: z.number().optional()
      })
    ),
    references: z.array(z.object({ id: z.string(), label: z.string(), text: z.string() })),
    selection: z
      .object({
        profileId: z.string(),
        model: z.string().nullish(),
        effort: z.string().nullish(),
        accessMode: accessMode.optional()
      })
      .nullable(),
    activeEpochId: z.string().nullable(),
    epochs: z.array(epoch),
    pending: z
      .object({
        key: z.string(),
        epochId: z.string(),
        question: z.string(),
        attachmentIds: z.array(z.string()).optional(),
        referenceIds: z.array(z.string()).optional(),
        state: z.enum(['sending', 'accepted', 'rejected', 'unknown'])
      })
      .nullable(),
    displayQuestions: z.record(z.string(), z.string()),
    card: z
      .object({
        id: z.string(),
        question: z.string(),
        target: route,
        budget: z.number(),
        includeModelViews: z.boolean(),
        proposal: proposal.nullable(),
        state: z.enum(['preparing', 'draft', 'failed', 'sending', 'sent', 'unknown']),
        notice: z.string().optional()
      })
      .nullable()
  })
  .refine(
    ({ activeEpochId, epochs, pending }) =>
      (activeEpochId === null || epochs.some(({ id }) => id === activeEpochId)) &&
      (!pending || epochs.some(({ id }) => id === pending.epochId))
  )

export const discussionStateSchema: z.ZodType<DiscussionState> = z
  .object({
    version: z.literal(1),
    activeId: z.string().nullable(),
    distillProfileId: z.string().nullable(),
    topics: z.array(topic)
  })
  .refine(
    ({ activeId, topics }) =>
      (activeId === null || topics.some(({ id }) => id === activeId)) &&
      new Set(topics.map(({ id }) => id)).size === topics.length &&
      new Set(topics.flatMap(({ epochs }) => epochs.map(({ id }) => id))).size ===
        topics.reduce((count, { epochs }) => count + epochs.length, 0)
  )
