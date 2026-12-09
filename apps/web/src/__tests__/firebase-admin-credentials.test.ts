import { describe, expect, it } from 'vitest'
import {
  assertServiceAccountProject,
  parseServiceAccount,
  ServiceAccountError,
} from '@/lib/firebase-admin-credentials'

const PRIVATE_KEY = '-----BEGIN PRIVATE KEY-----\nnot-a-real-key\n-----END PRIVATE KEY-----\n'

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64')
}

describe('parseServiceAccount', () => {
  it('reads project, e-mail and key from base64 JSON', () => {
    const parsed = parseServiceAccount(
      encode({ project_id: 'p', client_email: 'sa@p.iam.gserviceaccount.com', private_key: PRIVATE_KEY, type: 'service_account' })
    )
    expect(parsed).toEqual({ projectId: 'p', clientEmail: 'sa@p.iam.gserviceaccount.com', privateKey: PRIVATE_KEY })
  })

  it('fails with a clear message when the variable is missing', () => {
    expect(() => parseServiceAccount(undefined)).toThrow(/FIREBASE_SERVICE_ACCOUNT_BASE64 is not set/)
    expect(() => parseServiceAccount('  ')).toThrow(ServiceAccountError)
  })

  it('rejects values that are not base64 JSON, without echoing them', () => {
    const secret = 'super-secret-value'
    expect(() => parseServiceAccount(secret)).toThrow(ServiceAccountError)
    try {
      parseServiceAccount(secret)
    } catch (error) {
      expect(String(error)).not.toContain(secret)
    }
  })

  it('rejects JSON that is not a service account', () => {
    expect(() => parseServiceAccount(encode({ project_id: 'p' }))).toThrow(/not a service account key/)
    expect(() => parseServiceAccount(encode('text'))).toThrow(ServiceAccountError)
  })

  it('does not put the private key into error messages', () => {
    try {
      parseServiceAccount(encode({ private_key: PRIVATE_KEY }))
    } catch (error) {
      expect(String(error)).not.toContain('not-a-real-key')
    }
  })
})

describe('assertServiceAccountProject', () => {
  it('accepts the matching project and rejects another', () => {
    expect(() => assertServiceAccountProject({ projectId: 'a' }, 'a')).not.toThrow()
    expect(() => assertServiceAccountProject({ projectId: 'a' }, 'b')).toThrow(/belongs to project "a"/)
  })
})
