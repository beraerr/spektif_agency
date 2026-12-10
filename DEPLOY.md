# Deploying the EU demo

One Firebase project (Blaze plan, `europe-west4`) is the backend; the Next.js app runs as a Docker container on
your VPS behind your existing Caddy. Do the steps once, in order. `<PROJECT_ID>` is your Firebase project id,
`<DOMAIN>` the subdomain (for example `spektif.beraergin.com`).

What the setup consists of:

| Part | Where | Files |
| --- | --- | --- |
| Auth, Firestore, Storage, HTTP functions, Firestore triggers, 2 scheduled functions | Firebase (`europe-west4`) | `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `storage.rules`, `functions/` |
| Web app | Docker on the VPS, behind Caddy | `Dockerfile.web`, `deploy/` |
| Public demo behaviour | `DEMO_MODE=true` (functions) + `NEXT_PUBLIC_DEMO_MODE=true` (web build) + `DEMO_MODE=true` (web container) | `functions/.env.<PROJECT_ID>`, `deploy/.env.build`, `deploy/.env.runtime` |

Prerequisites on your machine: Node 22, Bun, Java 21 (`deploy:check` runs the backend tests on the Firebase
emulators), the repository installed with `bun install && cd functions && npm install && cd ..`, and `bunx firebase login`.

---

## 1. Create the Firebase project

In the [Firebase console](https://console.firebase.google.com/):

1. **Add project** → name it, id becomes `<PROJECT_ID>`. Google Analytics is not needed.
2. **Upgrade to Blaze** (pay as you go; Cloud Functions and the nightly job need it).
3. **Set a budget alert right away**: Google Cloud console → Billing → *Budgets & alerts* → create a budget
   (for example 5 EUR/month) with e-mail alerts at 50 %, 90 % and 100 %. Alerts do not stop spending; they tell you.
   See "Costs" below for what to expect.
4. **Build → Authentication → Get started → Sign-in method → Email/Password → Enable** (leave "Email link" off).
5. **Build → Firestore Database → Create database** → *Standard* edition → location **`europe-west4`** →
   **Start in production mode** (the rules from this repository are deployed in step 4).
6. **Build → Storage → Get started** → production mode → location **`europe-west4`**.
   (Buckets outside the US free region need Blaze, which you have.)

## 2. Register the web app and fill `deploy/.env.build`

1. Project settings (gear) → **General** → *Your apps* → **Web** (`</>`) → register (no Firebase Hosting).
2. Copy the `firebaseConfig` values into the build file:

   ```bash
   cp deploy/.env.build.example deploy/.env.build
   $EDITOR deploy/.env.build
   ```

   | Variable | Value |
   | --- | --- |
   | `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | `projectId` |
   | `NEXT_PUBLIC_FIREBASE_API_KEY` | `apiKey` |
   | `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | `authDomain` |
   | `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | `storageBucket` |
   | `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | `messagingSenderId` |
   | `NEXT_PUBLIC_FIREBASE_APP_ID` | `appId` |
   | `NEXT_PUBLIC_FIREBASE_FUNCTIONS_URL` | `https://europe-west4-<PROJECT_ID>.cloudfunctions.net` |
   | `NEXT_PUBLIC_DEMO_MODE` | `true` |
   | `CADDY_NETWORK` | name of the Docker network of your Caddy container (step 8) |

   These values are public (they end up in the browser bundle). The web API key is not a secret.

## 3. Service account for the Next.js server, and `NEXTAUTH_SECRET`

The Next.js server uses the Admin SDK for three things: it verifies the Firebase ID token at login **with the
revocation check** (`apps/web/src/lib/auth.ts`, `verifyIdToken(token, true)`, which looks the account up in Firebase
Auth), it **reads** `users/{uid}` and `usernames/{username}`, and it **mints custom tokens** (username sign-in and
the `/demo` page). It never writes. Minting a custom token is signed locally with the key's private key, so it needs
no extra role. The minimum is read access to Auth and Firestore, and a dedicated account is better than the
all-powerful default Admin SDK key:

```bash
gcloud config set project <PROJECT_ID>
gcloud iam service-accounts create spektif-web --display-name "Spektif web server (read only)"
SA=spektif-web@<PROJECT_ID>.iam.gserviceaccount.com
gcloud projects add-iam-policy-binding <PROJECT_ID> --member "serviceAccount:$SA" --role roles/firebaseauth.viewer   # look up accounts (revocation check)
gcloud projects add-iam-policy-binding <PROJECT_ID> --member "serviceAccount:$SA" --role roles/datastore.viewer      # read users/{uid}
gcloud iam service-accounts keys create "$HOME/spektif-web-key.json" --iam-account "$SA"
```

(No `gcloud`? Console → IAM & Admin → Service accounts → Create, grant the same two roles, Keys → Add key → JSON.
If your organization blocks key creation, use the console's *Firebase Admin SDK* account instead — broader than
needed, but the same variable. The login in the smoke test (step 9) proves the permissions are sufficient.)

Create `deploy/.env.runtime` — **on the VPS** (step 8), or here and copy it over with `scp`:

```bash
cp deploy/.env.runtime.example deploy/.env.runtime
echo "FIREBASE_SERVICE_ACCOUNT_BASE64=$(base64 -w0 $HOME/spektif-web-key.json)"   # paste into deploy/.env.runtime
openssl rand -base64 32                                                           # NEXTAUTH_SECRET
$EDITOR deploy/.env.runtime    # also set NEXTAUTH_URL=https://<DOMAIN>
shred -u "$HOME/spektif-web-key.json"                                             # the key now lives only in the env file
```

The container refuses to start when any of the three variables is missing or when the key belongs to another project.

## 4. Deploy rules, indexes, Storage rules and functions

```bash
bunx firebase use --add          # pick <PROJECT_ID>, alias: prod   (writes .firebaserc, git-ignored)
cp functions/.env.example functions/.env.<PROJECT_ID>
$EDITOR functions/.env.<PROJECT_ID>
```

```dotenv
ORGANIZATION_TIME_ZONE=Europe/Warsaw
DEMO_MODE=true
ALLOWED_WEB_ORIGINS=https://<DOMAIN>
```

`ALLOWED_WEB_ORIGINS` is the CORS allow-list: in production **only** these origins may call the functions from a
browser (comma-separated, `https://host`, no trailing slash). `DEMO_MODE=true` also arms the nightly reset at
03:00 `Europe/Warsaw` — do not set it on a deployment that holds real data.

```bash
bun run deploy:check             # checks .firebaserc + functions/.env.<PROJECT_ID>, builds the functions, runs the backend tests (about 4 min)
bun run deploy:firebase          # firestore rules + indexes, storage rules, functions → the "prod" alias
```

The first functions deploy enables a few Google APIs (Cloud Build, Artifact Registry, Cloud Run, Eventarc,
Cloud Scheduler) and may ask whether to delete old container images after N days — answer yes (e.g. 1 day).
Indexes build in the background for a minute or two (Firestore console → Indexes: all *Enabled*).

## 5. Seed the demo organization

The seed refuses to run against an organization that already has data unless you pass `--reset`.

1. Console → Project settings → **Service accounts** → *Generate new private key* (Firebase Admin SDK).
   Save it **outside the repository**, e.g. `~/keys/<PROJECT_ID>-admin.json`.
2. ```bash
   npm --prefix functions run build
   GOOGLE_APPLICATION_CREDENTIALS=$HOME/keys/<PROJECT_ID>-admin.json \
     node scripts/seed-production.mjs --project <PROJECT_ID>
   ```
   It checks that `--project` is the project of the credentials, prints what it will do, and asks you to type the
   project id. `--yes` skips the question, `--reset` wipes the organization first. It reads
   `ORGANIZATION_TIME_ZONE` from `functions/.env.<PROJECT_ID>`.
3. Delete the key (or revoke it in the console) when you are done.

The demo accounts get **random passwords** that are generated during the seed and never printed, logged or stored:
nobody can sign in to them through the sign-in form. Visitors enter the demo through `/demo` (see step 9), which
signs them in with a Firebase custom token. **Re-run the seed (`--reset`) after updating from an older version**:
the old accounts still carry the retired public passwords and lack the `isDemo` / `demoEntry` markers.

From now on `resetDemo` repeats this every night.

## 6. Firebase Auth: authorized domain

Console → Authentication → **Settings → Authorized domains → Add domain** → `<DOMAIN>`.
(`localhost` and `<PROJECT_ID>.firebaseapp.com` are already there.)

## 7. DNS (Cloudflare)

Add an **A record** `<subdomain>` → the VPS IP address (and an `AAAA` if you use IPv6).

**Proxy status: start with *DNS only* (grey cloud).** Caddy then obtains and renews the Let's Encrypt
certificate itself, and visitors connect straight to your server — the simplest setup that works.
If you prefer the orange cloud: set Cloudflare *SSL/TLS → Overview* to **Full (strict)** (never *Flexible*, it
causes redirect loops), let Caddy obtain its certificate first (grey cloud) or use a Caddy DNS-challenge setup,
and remember the visitor IP then arrives in `CF-Connecting-IP`.

## 8. The VPS

```bash
git clone <your repository url> spektif && cd spektif
cp deploy/.env.build.example   deploy/.env.build     # or copy the one from step 2
cp deploy/.env.runtime.example deploy/.env.runtime   # or copy the one from step 3
$EDITOR deploy/.env.build deploy/.env.runtime
```

Find the Docker network your Caddy container uses and put its name into `CADDY_NETWORK` (`deploy/.env.build`):

```bash
docker inspect <caddy-container> --format '{{json .NetworkSettings.Networks}}'
# no shared network yet?   docker network create caddy && docker network connect caddy <caddy-container>
```

Build and start (the build needs about 2 GB of RAM; add swap on a small VPS):

```bash
docker compose --env-file deploy/.env.build -f deploy/docker-compose.yml up -d --build
docker compose -f deploy/docker-compose.yml ps      # "healthy" after ~30 s
docker compose -f deploy/docker-compose.yml logs web
```

Add the site block of `deploy/Caddyfile.snippet` (with your `<DOMAIN>`) to the Caddyfile of your existing Caddy and reload:

```bash
docker exec <caddy-container> caddy validate --config /etc/caddy/Caddyfile
docker exec <caddy-container> caddy reload   --config /etc/caddy/Caddyfile
curl -i https://<DOMAIN>/api/health        # {"ok":true}
```

The container publishes no port; Caddy reaches it as `spektif-web:3000`. If Caddy runs on the host (or you do
not want a shared network): in `deploy/docker-compose.yml` remove `networks:` from the service, uncomment
`ports: ["127.0.0.1:3100:3000"]` and use `reverse_proxy 127.0.0.1:3100`.

## 9. Smoke test

Open `https://<DOMAIN>/en` and check:

- [ ] Landing page loads in tr / en / pl (language switcher); `/privacy` shows its placeholder.
- [ ] `/en/auth/login` shows only the sign-in form (**Email or username** and **Password**), no demo cards. Typing a demo
      account's e-mail with any password shows the normal "invalid credentials" error.
- [ ] `/en/demo` shows four role cards. Enter as each role: **Admin**, **Employee**, **Accountant**, **Client**
      — each lands on its own dashboard without a password. With `DEMO_MODE` off the page answers 404.
- [ ] The slim banner "Demo — data resets every night" shows when signed in and can be dismissed.
- [ ] **Realtime board**: open the same board in two windows (two users), move a card in one; it moves in the other.
- [ ] **Chat**: send a message in a channel from one window; it appears in the other; unread badge updates.
- [ ] **Notifications**: add the employee to a card / comment with an @mention as admin; the bell of the employee updates.
- [ ] **Calendar**: month view shows items and card deadlines; create and complete an item.
- [ ] **Accounting** (admin / accountant): entries and totals load; the employee and client cannot open it.
- [ ] Upload an attachment to a card (under 10 MB); it appears and downloads.
- [ ] Demo protection: as admin, try to change the e-mail of a demo employee → translated "cannot be changed" error.
- [ ] Browser console: no CORS errors. Functions logs (`bunx firebase functions:log --project prod`): no errors.
- [ ] The next morning: data is back to the seeded state, and `bunx firebase functions:log --only resetDemo --project prod` shows `resetDemo: done`.

## 10. Updating later

Web only (frontend changes):

```bash
git pull
docker compose --env-file deploy/.env.build -f deploy/docker-compose.yml up -d --build
```

Backend changes (functions, rules, indexes): `bun run deploy:check && bun run deploy:firebase`.
Changing a `NEXT_PUBLIC_*` value or `DEMO_MODE` needs the web rebuild / a functions deploy respectively.
Keep `NEXT_PUBLIC_DEMO_MODE` (web) and `DEMO_MODE` (functions) in step.

## 11. Rolling back

- **Web**: before updating, keep the running image: `docker tag spektif-web:latest spektif-web:previous`.
  Roll back with `git checkout <previous commit>` and the same `up -d --build`, or point `image:` at
  `spektif-web:previous` and run `docker compose -f deploy/docker-compose.yml up -d --no-build`.
- **Functions**: `git checkout <previous commit> && bun run deploy:firebase` (functions are rebuilt from the checkout).
  One function: `bunx firebase functions:delete <name> --project prod`.
- **Firestore / Storage rules**: Console → Firestore → Rules → *Rules history* → pick an older release → *Publish*
  (same for Storage). Or redeploy from the older commit.
- **Indexes**: only additive changes are deployed; a wrong index can be deleted in the console.
- **Data**: the demo data is disposable — `node scripts/seed-production.mjs --project <PROJECT_ID> --reset`.

## Costs on Blaze

A demo with a handful of visitors stays at or near zero. The budget alert from step 1 is the safety net.

- **Scheduled functions**: two Cloud Scheduler jobs (`sendDailyDeadlineReminders`, `resetDemo`). Three jobs per billing
  account are free; each run is one function invocation. `resetDemo` rewrites about 1,000 documents and, through the
  Firestore triggers, causes a few hundred more short invocations — far below the 2 M free invocations per month.
- **Firestore reads from listeners**: every open board, chat, notification bell and activity feed is a realtime
  listener; each snapshot counts as document reads (free: 50,000 reads, 20,000 writes and 20,000 deletes per day).
  A demo session reads a few hundred documents per page; the reset writes/deletes about a thousand per night.
  Left-open tabs of many visitors are the only way to climb — watch *Usage* in the Firestore console.
- **Storage**: uploads are capped at 10 MB per file by the app and at 50 MB per organization in demo mode, and cleared
  every night. In `europe-west4` Storage has no free quota but costs about 0.02 USD per GB-month — cents at most.
  Downloads are billed as network egress, which is irrelevant at demo volume.
- **Functions build/runtime**: HTTP functions scale to zero (`maxInstances: 10`). Deploys use Cloud Build and keep
  container images in Artifact Registry (0.5 GB free) — accept the cleanup policy when `firebase deploy` offers it.
- **Auth** (e-mail/password) is free up to 50,000 monthly active users.
- **The VPS** is yours; nothing in this setup adds cost there.

## Known limits of the demo protections

- The backend refuses to change e-mail/username/password/role of demo accounts, to delete them, or to exceed the storage cap.
  A signed-in visitor could still call Firebase Auth's public REST API directly (`accounts:update`) with their own
  token and change *their own* password. The nightly reset recreates the accounts and revokes all sessions, which
  bounds the damage to one day; closing it completely needs Identity Platform blocking functions (out of scope).
- Uploads are capped per organization with a read-then-write check, so two simultaneous uploads can overshoot slightly.
