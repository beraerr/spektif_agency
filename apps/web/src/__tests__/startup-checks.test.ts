import { describe, expect, it } from 'vitest'
import { runtimeConfigProblem } from '@/lib/startup-checks'

const SERVICE_ACCOUNT = Buffer.from(
  JSON.stringify({ project_id: 'p', client_email: 'sa@p.iam.gserviceaccount.com', private_key: 'key' })
).toString('base64')

const complete: Record<string, string | undefined> = {
  NEXTAUTH_SECRET: 'secret',
  NEXTAUTH_URL: 'https://example.test',
  FIREBASE_SERVICE_ACCOUNT_BASE64: SERVICE_ACCOUNT,
}

describe('runtimeConfigProblem', () => {
  it('accepts a complete configuration', () => {
    expect(runtimeConfigProblem(complete, 'p')).toBeNull()
  })

  it('names the missing variables', () => {
    expect(runtimeConfigProblem({ ...complete, NEXTAUTH_SECRET: undefined }, 'p')).toMatch(/NEXTAUTH_SECRET/)
    expect(runtimeConfigProblem({ ...complete, NEXTAUTH_URL: '' }, 'p')).toMatch(/NEXTAUTH_URL/)
  })

  it('fails when the service account is missing or belongs to another project', () => {
    expect(runtimeConfigProblem({ ...complete, FIREBASE_SERVICE_ACCOUNT_BASE64: undefined }, 'p')).toMatch(
      /FIREBASE_SERVICE_ACCOUNT_BASE64 is not set/
    )
    expect(runtimeConfigProblem(complete, 'other')).toMatch(/belongs to project "p"/)
  })

  it('never repeats a secret in the message', () => {
    const problem = runtimeConfigProblem({ ...complete, FIREBASE_SERVICE_ACCOUNT_BASE64: 'plain-secret-text' }, 'p')
    expect(problem).not.toBeNull()
    expect(problem).not.toContain('plain-secret-text')
  })
})
