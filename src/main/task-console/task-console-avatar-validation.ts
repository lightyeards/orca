import { isSettableBotAvatar } from '../../shared/bot-avatar'
import { readPngDimensions } from '../../shared/file-preview/raster-image-dimensions'
import {
  DEFAULT_TASK_CONSOLE_AVATAR,
  TASK_CONSOLE_AVATAR_SIZE,
  taskConsoleAvatarAgentId,
  taskConsoleAvatarData,
  taskConsoleAvatarUploadId
} from '../../shared/task-console/task-console-avatar'

const PNG_END = Buffer.from([0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130])

export function isTaskConsoleAvatarPng(png: Buffer): boolean {
  const size = readPngDimensions(png)
  return (
    size?.width === TASK_CONSOLE_AVATAR_SIZE &&
    size.height === TASK_CONSOLE_AVATAR_SIZE &&
    png.byteLength >= 57 &&
    png.subarray(-PNG_END.length).equals(PNG_END)
  )
}

export function decodeTaskConsoleAvatar(value: string): Buffer | null {
  const encoded = taskConsoleAvatarData(value)
  if (!encoded) {
    return null
  }
  const png = Buffer.from(encoded, 'base64')
  return png.toString('base64') === encoded && isTaskConsoleAvatarPng(png) ? png : null
}

export function normalizeTaskConsoleAvatar(value: string | undefined): string {
  const avatar = value?.trim() || DEFAULT_TASK_CONSOLE_AVATAR
  if (
    taskConsoleAvatarUploadId(avatar) ||
    taskConsoleAvatarAgentId(avatar) ||
    (avatar.length <= 40 &&
      (!avatar.includes(':') || avatar.startsWith('mascot:')) &&
      isSettableBotAvatar(avatar))
  ) {
    return avatar
  }
  throw new Error('Invalid Task Console avatar. Choose a built-in image or upload a valid picture.')
}
