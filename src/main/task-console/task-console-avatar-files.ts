import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, open, realpath, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  MAX_TASK_CONSOLE_AVATAR_BASE64_CHARS,
  TASK_CONSOLE_AVATAR_DATA_PREFIX,
  taskConsoleAvatarUploadId
} from '../../shared/task-console/task-console-avatar'
import { decodeTaskConsoleAvatar, isTaskConsoleAvatarPng } from './task-console-avatar-validation'

const MAX_AVATAR_BYTES = (MAX_TASK_CONSOLE_AVATAR_BASE64_CHARS / 4) * 3

async function getAvatarDirectory(baseDir: string, create: boolean): Promise<string> {
  if (create) {
    await mkdir(baseDir, { recursive: true, mode: 0o700 })
  }
  // Resolve the profile path itself, but never allow a redirected avatars subdirectory.
  const base = await realpath(baseDir)
  const directory = join(base, 'avatars')
  if (create) {
    await mkdir(directory, { recursive: true, mode: 0o700 })
  }
  const info = await lstat(directory)
  if (!info.isDirectory() || (await realpath(directory)) !== directory) {
    throw new Error('Invalid Task Console avatars directory')
  }
  return directory
}

export async function readTaskConsoleAvatar(
  baseDir: string,
  reference: unknown
): Promise<string | null> {
  const id = typeof reference === 'string' ? taskConsoleAvatarUploadId(reference) : null
  if (!id) {
    return null
  }
  try {
    const directory = await getAvatarDirectory(baseDir, false)
    const path = join(directory, `${id}.png`)
    const entry = await lstat(path)
    if (!entry.isFile() || entry.size > MAX_AVATAR_BYTES) {
      return null
    }
    const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
    try {
      const opened = await handle.stat()
      if (
        !opened.isFile() ||
        opened.size !== entry.size ||
        opened.ino !== entry.ino ||
        opened.dev !== entry.dev
      ) {
        return null
      }
      const png = Buffer.alloc(entry.size)
      const { bytesRead } = await handle.read(png, 0, entry.size, 0)
      return bytesRead === entry.size && isTaskConsoleAvatarPng(png)
        ? `${TASK_CONSOLE_AVATAR_DATA_PREFIX}${png.toString('base64')}`
        : null
    } finally {
      await handle.close()
    }
  } catch {
    return null
  }
}

/** Stores a draft image only as part of create/update. Roll back the new file when profile save fails. */
export async function saveWithTaskConsoleAvatar<TFields extends { avatar?: string }, TResult>(
  baseDir: string,
  fields: TFields,
  save: (fields: TFields) => Promise<TResult>
): Promise<TResult> {
  if (!fields.avatar?.startsWith('data:')) {
    return save(fields)
  }
  const png = decodeTaskConsoleAvatar(fields.avatar)
  if (!png) {
    throw new Error(
      'Invalid Task Console avatar. Choose a built-in image or upload a valid picture.'
    )
  }
  const directory = await getAvatarDirectory(baseDir, true)
  const id = randomUUID()
  const path = join(directory, `${id}.png`)
  await writeFile(path, png, { mode: 0o600, flag: 'wx' })
  let kept = false
  try {
    const saved = await save({ ...fields, avatar: `upload:${id}` })
    kept = saved !== null
    return saved
  } finally {
    if (!kept) {
      await unlink(path).catch(() => undefined)
    }
  }
}
