import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage'
import { BOARD_BACKGROUND_CONTENT_TYPES, MAX_BOARD_BACKGROUND_BYTES } from '@spektif/shared/limits'
import { apiClient } from '@/lib/api'
import { getFirebaseStorage } from '@/lib/firebase-storage'

export type BoardBackgroundUploadError =
  | { code: 'tooLarge'; maxBytes: number }
  | { code: 'badType' }
  | { code: 'aborted' }

/**
 * Uploads a board-background image to Storage under the organization prefix.
 * Asks the backend first (admin check + demo storage cap), then streams the file with progress.
 */
export async function uploadBoardBackground(
  boardId: string,
  file: File,
  onProgress: (percent: number) => void
): Promise<string> {
  if (!(BOARD_BACKGROUND_CONTENT_TYPES as readonly string[]).includes(file.type)) {
    const error: BoardBackgroundUploadError = { code: 'badType' }
    throw error
  }
  if (file.size > MAX_BOARD_BACKGROUND_BYTES) {
    const error: BoardBackgroundUploadError = { code: 'tooLarge', maxBytes: MAX_BOARD_BACKGROUND_BYTES }
    throw error
  }

  const { objectPath } = await apiClient.prepareBoardBackgroundUpload(boardId, {
    size: file.size,
    contentType: file.type,
  })

  const storageRef = ref(getFirebaseStorage(), objectPath)
  const task = uploadBytesResumable(storageRef, file, { contentType: file.type })

  return new Promise((resolve, reject) => {
    task.on(
      'state_changed',
      (snapshot) => {
        const percent = snapshot.totalBytes === 0
          ? 0
          : Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)
        onProgress(percent)
      },
      (error) => {
        console.error(`[backgrounds] Upload of board ${boardId} failed:`, error)
        reject(error)
      },
      () => {
        getDownloadURL(task.snapshot.ref)
          .then(resolve)
          .catch(reject)
      }
    )
  })
}
