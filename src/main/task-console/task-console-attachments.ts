import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import type {
  SaveTaskConsoleAttachmentInput,
  TaskConsoleAttachment
} from '../../shared/task-console/task-console-types'

const MIME_TO_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg'
}

function sanitizeSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_')
}

function stripDataUrlPrefix(raw: string): string {
  const commaIdx = raw.indexOf(',')
  if (raw.startsWith('data:') && commaIdx >= 0) {
    return raw.slice(commaIdx + 1)
  }
  return raw
}

/**
 * Save a pasted/uploaded multimodal image into `<baseDir>/attachments/<groupId>/`
 * and return its persistent attachment metadata for DB storage and native-chat delivery.
 */
export function saveTaskConsoleAttachment(
  baseDir: string,
  input: SaveTaskConsoleAttachmentInput
): TaskConsoleAttachment {
  const safeGroupId = sanitizeSegment(input.groupId)
  const dir = join(baseDir, 'attachments', safeGroupId)
  mkdirSync(dir, { recursive: true })

  const id = `att_${randomUUID().slice(0, 10)}`
  const ext = extname(input.fileName) || MIME_TO_EXT[input.mimeType.toLowerCase()] || '.png'
  const safeName = `${id}${ext}`
  const localPath = join(dir, safeName)

  const rawBase64 = stripDataUrlPrefix(input.base64Data)
  const buffer = Buffer.from(rawBase64, 'base64')
  writeFileSync(localPath, buffer)

  const previewDataUrl = `data:${input.mimeType || 'image/png'};base64,${rawBase64}`
  return {
    id,
    fileName: input.fileName || safeName,
    mimeType: input.mimeType || 'image/png',
    localPath,
    previewDataUrl,
    sizeBytes: buffer.byteLength
  }
}
