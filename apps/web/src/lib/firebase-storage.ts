import { getStorage, connectStorageEmulator, type FirebaseStorage } from 'firebase/storage'
import app from '@/lib/firebase'
import { config } from '@/lib/config'

const EMULATOR_STORAGE_HOST = 'localhost'
const EMULATOR_STORAGE_PORT = 9199

let storage: FirebaseStorage | null = null
let emulatorConnected = false

/** Lazily initialises Firebase Storage and points it at the emulator in development. */
export function getFirebaseStorage(): FirebaseStorage {
  if (!storage) {
    storage = getStorage(app)
  }
  if (config.useEmulators && typeof window !== 'undefined' && !emulatorConnected) {
    connectStorageEmulator(storage, EMULATOR_STORAGE_HOST, EMULATOR_STORAGE_PORT)
    emulatorConnected = true
  }
  return storage
}
