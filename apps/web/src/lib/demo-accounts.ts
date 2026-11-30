/**
 * Demo logins offered on the login page when NEXT_PUBLIC_DEMO_MODE=true.
 * They are the accounts created by the emulator seed (functions/src/seed/demo-data.ts);
 * this is the one place in the web app where credentials may be listed.
 */
export type DemoRole = 'admin' | 'employee' | 'accountant' | 'client'

export interface DemoAccount {
  role: DemoRole
  email: string
  password: string
}

export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { role: 'admin', email: 'admin@spektif.com', password: 'admin123' },
  { role: 'employee', email: 'lena.fischer@spektif.com', password: 'employee123' },
  { role: 'accountant', email: 'marcus.hale@spektif.com', password: 'employee123' },
  { role: 'client', email: 'bellavista@spektif.com', password: 'client123' },
]
