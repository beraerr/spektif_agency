const PRODUCTION_STORAGE_HOST = 'https://firebasestorage.googleapis.com';

/**
 * Download URL of a Storage object that carries a `firebaseStorageDownloadTokens` token, so it can be read
 * without signing in. Points at the Storage emulator while one is configured.
 */
export function storageDownloadUrl(bucketName: string, objectPath: string, token: string): string {
  const emulatorHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
  const host = emulatorHost ? `http://${emulatorHost}` : PRODUCTION_STORAGE_HOST;
  return `${host}/v0/b/${bucketName}/o/${encodeURIComponent(objectPath)}?alt=media&token=${token}`;
}
