import { avatarPngFromBlob } from '@/components/bots/avatars/bot-avatar-intake'
import { decodeBase64Bytes } from '@/lib/base64-bytes'
import {
  TASK_CONSOLE_AVATAR_SIZE,
  taskConsoleAvatarData
} from '../../../../shared/task-console/task-console-avatar'

/** Reuse Bot's file safety checks and crop, then store only a compact, rasterized local image. */
export async function taskConsoleAvatarFromFile(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Unsupported Task Console avatar format')
  }
  const png = await avatarPngFromBlob(file)
  const bitmap = await createImageBitmap(new Blob([decodeBase64Bytes(png)], { type: 'image/png' }))
  const canvas = document.createElement('canvas')
  try {
    canvas.width = TASK_CONSOLE_AVATAR_SIZE
    canvas.height = TASK_CONSOLE_AVATAR_SIZE
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error('Avatar canvas is unavailable')
    }
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const data = canvas.toDataURL('image/png')
    if (!taskConsoleAvatarData(data)) {
      throw new Error('Invalid or oversized avatar')
    }
    return data
  } finally {
    bitmap.close()
    canvas.width = 0
    canvas.height = 0
  }
}
