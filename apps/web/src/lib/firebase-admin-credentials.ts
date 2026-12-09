import type { ServiceAccount } from 'firebase-admin/app'

/** Name of the environment variable that carries the service account (base64-encoded JSON). */
export const SERVICE_ACCOUNT_ENV = 'FIREBASE_SERVICE_ACCOUNT_BASE64'

export class ServiceAccountError extends Error {}

/**
 * Decodes the service account the Next.js server uses for the Admin SDK.
 * Error messages never contain the decoded value (it holds a private key).
 */
export function parseServiceAccount(base64: string | undefined): ServiceAccount & { projectId: string } {
  if (!base64 || base64.trim() === '') {
    throw new ServiceAccountError(
      `${SERVICE_ACCOUNT_ENV} is not set. Put the base64-encoded service account JSON into the runtime environment ` +
        '(see DEPLOY.md, step 3).'
    )
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(base64.trim(), 'base64').toString('utf8'))
  } catch {
    throw new ServiceAccountError(`${SERVICE_ACCOUNT_ENV} is not base64-encoded JSON (e.g. \`base64 -w0 key.json\`).`)
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new ServiceAccountError(`${SERVICE_ACCOUNT_ENV} does not contain a JSON object.`)
  }
  const { project_id: projectId, client_email: clientEmail, private_key: privateKey } = parsed as Record<string, unknown>
  if (typeof projectId !== 'string' || typeof clientEmail !== 'string' || typeof privateKey !== 'string') {
    throw new ServiceAccountError(
      `${SERVICE_ACCOUNT_ENV} is not a service account key: project_id, client_email and private_key are required.`
    )
  }
  return { projectId, clientEmail, privateKey }
}

/** The service account must belong to the project the web app is built for. */
export function assertServiceAccountProject(serviceAccount: { projectId: string }, expectedProjectId: string): void {
  if (serviceAccount.projectId !== expectedProjectId) {
    throw new ServiceAccountError(
      `The service account belongs to project "${serviceAccount.projectId}" but NEXT_PUBLIC_FIREBASE_PROJECT_ID is "${expectedProjectId}".`
    )
  }
}
