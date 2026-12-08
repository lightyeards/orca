import { randomUUID } from 'node:crypto'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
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

function attachmentDirectory(baseDir: string, groupId: string): string {
  if (!/^tcg_[a-z0-9]+$/i.test(groupId)) {
    throw new Error('Invalid task collection id')
  }
  return join(baseDir, 'attachments', groupId)
}

function stripDataUrlPrefix(raw: string): string {
  const commaIdx = raw.indexOf(',')
  if (raw.startsWith('data:') && commaIdx !== -1) {
    return raw.slice(commaIdx + 1)
  }
  return raw
}

/**
 * Save a pasted/uploaded multimodal image into `<baseDir>/attachments/<groupId>/`
 * and return its persistent attachment metadata for DB storage and native-chat delivery.
 */
export async function saveTaskConsoleAttachment(
  baseDir: string,
  input: SaveTaskConsoleAttachmentInput
): Promise<TaskConsoleAttachment> {
  const mimeType = input.mimeType.toLowerCase()
  if (!Object.hasOwn(MIME_TO_EXT, mimeType)) {
    throw new Error('Unsupported image type')
  }
  const ext = MIME_TO_EXT[mimeType]
  const dir = attachmentDirectory(baseDir, input.groupId)
  await mkdir(dir, { recursive: true })

  const id = `att_${randomUUID().slice(0, 10)}`
  const safeName = `${id}${ext}`
  const localPath = join(dir, safeName)

  const rawBase64 = stripDataUrlPrefix(input.base64Data)
  const buffer = Buffer.from(rawBase64, 'base64')
  await writeFile(localPath, buffer)

  const previewDataUrl = `data:${mimeType};base64,${rawBase64}`
  return {
    id,
    fileName: input.fileName || safeName,
    mimeType,
    localPath,
    previewDataUrl,
    sizeBytes: buffer.byteLength
  }
}

export async function loadTaskConsoleAttachmentPreview(
  baseDir: string,
  groupId: string,
  attachment: TaskConsoleAttachment
): Promise<TaskConsoleAttachment> {
  if (attachment.previewDataUrl || !Object.hasOwn(MIME_TO_EXT, attachment.mimeType)) {
    return attachment
  }
  try {
    const dir = await realpath(attachmentDirectory(baseDir, groupId))
    const name = basename(attachment.localPath)
    if (!/^att_[a-f0-9-]+\.[a-z0-9]+$/i.test(name) || !name.startsWith(`${attachment.id}.`)) {
      return attachment
    }
    const path = await realpath(join(dir, name))
    if (dirname(path) !== dir) {
      return attachment
    }
    return {
      ...attachment,
      previewDataUrl: `data:${attachment.mimeType};base64,${(await readFile(path)).toString('base64')}`
    }
  } catch {
    return attachment
  }
}
