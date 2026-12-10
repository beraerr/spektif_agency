import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { DEMO_ADMIN, DEMO_CLIENTS, DEMO_EMPLOYEES, DEMO_ORGANIZATION } from '../src/seed/demo-data';

const REGION = 'europe-west4';

/** Reads a value the emulator runner (`firebase emulators:exec`) puts into the environment. */
function requiredEnv(...names: string[]): string {
  for (const name of names) {
    const value = process.env[name];
    if (value) return value;
  }
  throw new Error(`Missing environment variable (one of): ${names.join(', ')}. Run the tests through "npm run test:functions".`);
}

export const projectId = requiredEnv('GCLOUD_PROJECT');
const authHost = requiredEnv('FIREBASE_AUTH_EMULATOR_HOST');

/** The runner does not export the Functions host, so it is read from the emulator hub. */
async function emulatorHost(name: string): Promise<string> {
  const response = await fetch(`http://${requiredEnv('FIREBASE_EMULATOR_HUB')}/emulators`);
  if (!response.ok) {
    throw new Error(`Emulator hub answered ${response.status}`);
  }
  const emulators = (await response.json()) as Record<string, { host: string; port: number } | undefined>;
  const emulator = emulators[name];
  if (!emulator) throw new Error(`The ${name} emulator is not running`);
  return `${emulator.host}:${emulator.port}`;
}

export const functionsUrl = `http://${await emulatorHost('functions')}/${projectId}/${REGION}`;

function staffByRole(role: 'EMPLOYEE' | 'ACCOUNTANT', position: string) {
  const staff = DEMO_EMPLOYEES.find(user => user.role === role && user.position === position);
  if (!staff) throw new Error(`Demo staff not found: ${role} / ${position}`);
  return staff;
}

export const accounts = {
  admin: DEMO_ADMIN,
  // Member of the creative-studio board only.
  employee: staffByRole('EMPLOYEE', 'Senior Graphic Designer'),
  accountant: staffByRole('ACCOUNTANT', 'Finance Director'),
  // Has a work-log list on the creative-studio board.
  client: DEMO_CLIENTS[0]
};
export const organizationId = DEMO_ORGANIZATION.id;

interface SignInResponse {
  idToken: string;
  localId: string;
}

const authApp = initializeApp({ projectId }, 'test-helpers');

/**
 * Signs in as a seeded demo account. The seed gives them random passwords nobody knows, so (like the demo page)
 * the test mints a custom token with the Admin SDK and exchanges it through the Auth emulator for an ID token.
 */
export async function signInAs(account: { id: string }): Promise<SignInResponse> {
  const customToken = await getAuth(authApp).createCustomToken(account.id);
  const response = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: customToken, returnSecureToken: true })
    }
  );
  if (!response.ok) {
    throw new Error(`Custom-token sign-in failed for ${account.id}: ${response.status} ${await response.text()}`);
  }
  const body = (await response.json()) as { idToken: string; localId?: string };
  return { idToken: body.idToken, localId: account.id };
}

/** Signs in through the Auth emulator REST API (the same call the Firebase client SDK makes). */
export async function signIn(email: string, password: string): Promise<SignInResponse> {
  const response = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true })
    }
  );
  if (!response.ok) {
    throw new Error(`Sign-in failed for ${email}: ${response.status} ${await response.text()}`);
  }
  return response.json() as Promise<SignInResponse>;
}

export interface ApiResult {
  status: number;
  body: unknown;
  text: string;
}

export async function call(
  endpoint: string,
  options: { token?: string; method?: 'GET' | 'POST'; query?: Record<string, string>; body?: unknown } = {}
): Promise<ApiResult> {
  const query = options.query ? `?${new URLSearchParams(options.query).toString()}` : '';
  const response = await fetch(`${functionsUrl}/${endpoint}${query}`, {
    method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {})
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const text = await response.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Non-JSON answers are compared through `text`.
  }
  return { status: response.status, body, text };
}
