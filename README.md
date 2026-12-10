# Spektif Studio

A modern project management application optimized for Turkish users, built with Next.js frontend and Firebase backend.

## Current Architecture

- **Frontend**: Next.js 14 with TypeScript
- **Backend**: Firebase Functions (europe-west4)
- **Database**: Firebase Firestore (emulators for development)
- **Authentication**: NextAuth.js with credentials
- **Storage**: Firebase Storage

## 🚀 Quick Start (Local Development)

### Prerequisites
- Node.js 22
- Bun (package manager)
- Java JDK 21 (for Firebase emulators)

### 1. Install Dependencies
```bash
bun install
cd functions && npm install && cd ..
```

### 2. Start Everything
```bash
bun run dev:all
```
This builds the functions once, then runs the Firebase emulators (project `demo-spektif`), the functions TypeScript watcher, the web app, and a one-shot `seed-if-empty` process side by side. The seed process waits for the Functions emulator, checks whether the demo organization already exists (Admin SDK against the Firestore emulator only), and calls `seedDatabase` only when it is missing — so a first run or a wiped `emulator-data/` is enough to log in without a manual curl. You can also run the pieces separately with `bun run dev:emulators`, `bun run dev:functions`, `bun run dev:web` and `bun run dev:seed`.

- Web app: http://localhost:3000/tr
- Emulator UI: http://localhost:4000
- Firestore: http://localhost:8080
- Auth: http://localhost:9099
- Storage: http://localhost:9199
- Functions: http://localhost:5001

### 3. Reset the Database (optional)
`dev:all` seeds only when empty. To wipe and rewrite the demo data on purpose:
```bash
curl http://localhost:5001/demo-spektif/europe-west4/seedDatabase
```

### 4. Open the App
Go to http://localhost:3000/tr and sign in with the credentials below.

### 5. Login Credentials
Sign in with the seeded accounts (listed in the seed output and in `functions/src/seed/demo-data.ts`).
The seeded accounts are demo accounts: they have random passwords nobody knows, so the sign-in form (`/auth/login`, e-mail or username) never accepts them.
With `NEXT_PUBLIC_DEMO_MODE=true` and `DEMO_MODE=true` (server, see `apps/web/.env.example`) the page `/demo` signs you in as an Admin, Accountant, Employee or Client without a password: the Next.js route `POST /api/demo/session` mints a Firebase custom token for the seeded demo account of that role.
To try the sign-in form, enter `/demo` as the admin, create an employee (optionally with a username) and use the temporary password shown once after creation.
Passwords live in Firebase Auth only; every API call carries the Firebase ID token as a Bearer token. Re-run the seed (`curl .../seedDatabase`) after pulling this change: older seeded accounts still have the retired public passwords.

### 6. Notifications and deadline reminders
Staff get in-app notifications (bell in the header): added to a card, mentioned or commented on a card, and a reminder the day before a card is due.
The first three are written by Firestore triggers and appear live. The reminders run once a day at 08:00 as a scheduled function; the emulators do not run schedules, so trigger the same job by hand:
```bash
curl -X POST http://localhost:5001/demo-spektif/europe-west4/runDeadlineReminders
```
It answers with the day it reminded about and how many reminders it wrote (running it again writes none: ids are `deadline_<cardId>_<YYYY-MM-DD>`). The same run deletes notifications older than 60 days.
The endpoint refuses to run outside the emulators. "Tomorrow" is decided in the time zone of the organization, which is one setting for now: `ORGANIZATION_TIME_ZONE` (IANA name, default `Europe/Istanbul`), a Firebase param. Copy `functions/.env.example` to `functions/.env.local` (emulators) or `functions/.env.<project>` (deploy) to change it. Phase 6 moves it into the organization's settings.

### 7. Run the backend tests
`bun run test:functions` starts its own emulators (ports 15001/18080/19099/19199, see `firebase.test.json`) and runs the suites in `functions/test` (`test:functions:main`). A second emulator session with `DEMO_MODE=true` runs the demo-protection suite (`test:functions:demo`).

### 8. Verification build (does not break `next dev`)
`next build` writes into `apps/web/.next`, the same folder `next dev` uses. For a production build check that leaves a running dev server alone:
```bash
bun run --cwd apps/web build:check
```
It loads non-secret placeholders from `apps/web/.env.check` (see that file for the required variables) and writes to `apps/web/.next-check` instead of `.next`.

### 9. Deployment (EU demo)
The production setup is one Firebase project (Blaze, `europe-west4`) for the backend plus the Next.js app as a Docker image (`Dockerfile.web`) on a VPS behind Caddy. [`DEPLOY.md`](DEPLOY.md) is the one-time, step-by-step guide (Firebase project, service account, `deploy:check` / `deploy:firebase`, seeding with `scripts/seed-production.mjs`, DNS, `deploy/docker-compose.yml`, smoke test, rollback, costs).
- `deploy/` - compose file for the web container, Caddy site block, and the `*.example` env files (`.env.build` for the `NEXT_PUBLIC_*` build args, `.env.runtime` for the server secrets; the real files are git-ignored).
- `functions/.env.example` - params of the functions (`ORGANIZATION_TIME_ZONE`, `DEMO_MODE`, `ALLOWED_WEB_ORIGINS`); the real file is `functions/.env.<projectId>`.
- With `DEMO_MODE=true` the scheduled `resetDemo` function rewrites the demo organization every night and the backend protects the demo accounts. `seedDatabase` and `runDeadlineReminders` stay emulator-only.

### Stale git worktrees
Earlier debugging may have left unused entries under `.git/worktrees/`. Remove the stale records with `git worktree prune` (do not delete anything outside the repository by hand).

## 📁 Project Structure

```
spektif_agency/
├── apps/
│   └── web/                 # Next.js frontend
│       ├── src/
│       │   ├── app/         # App router pages
│       │   ├── components/  # React components
│       │   ├── hooks/       # Custom hooks
│       │   └── lib/         # Utilities & API client
│       └── messages/        # i18n translations (tr, en, pl)
├── Dockerfile.web           # Production image of the web app
├── deploy/                  # VPS compose file, Caddy snippet, env examples
├── DEPLOY.md                # Deployment guide
├── scripts/                 # Seed (emulator + production), deploy pre-flight check
├── functions/               # Firebase Functions backend
│   └── src/
│       └── index.ts         # All API endpoints
├── packages/                # Shared packages (eslint, typescript configs)
└── firebase.json            # Firebase configuration
```

## ✅ Completed Features

### Board Management (Trello-like)
- ✅ Create, update, delete boards
- ✅ Create, update, delete lists within boards
- ✅ Create, update, delete cards within lists
- ✅ Drag & drop cards between lists
- ✅ Drag & drop lists to reorder
- ✅ Card modal with detailed editing
- ✅ Card members (add/remove)
- ✅ Card attachments (file upload)
- ✅ Card due dates
- ✅ Custom board backgrounds

### Employee Management
- ✅ Create employees with roles
- ✅ Edit employee details
- ✅ Delete employees
- ✅ Role-based display (ADMIN, EMPLOYEE, ACCOUNTANT)

### Client Management
- ✅ Create clients
- ✅ Edit client details
- ✅ Delete clients
- ✅ Status tracking (Aktif/Pasif)

### Dashboard
- ✅ Home view with stats
- ✅ Templates/Boards view
- ✅ Members view
- ✅ Clients view (admin only)

### Internationalization
- ✅ Turkish (default)
- ✅ English
- ✅ Polish
- ✅ Language switcher

### Theme
- ✅ Dark mode
- ✅ Light mode
- ✅ Theme switcher

## 🚧 Unfinished Features (Need Implementation)

### Chat System
- 📌 Currently uses **mock data**
- 📌 Needs: Real-time messaging with WebSocket/Firestore
- 📌 Location: `apps/web/src/app/[locale]/org/[orgId]/chat/page.tsx`
- 📌 API endpoints needed in `functions/src/index.ts`:
  - `getConversations`
  - `createConversation`
  - `getMessages`
  - `sendMessage`

### Calendar (Organization Level)
- 📌 Currently uses **mock data**
- 📌 Location: `apps/web/src/app/[locale]/org/[orgId]/calendar/page.tsx`
- 📌 Needs: Integration with card due dates from all boards

### Accounting
- 📌 Currently uses **mock data**
- 📌 Location: `apps/web/src/app/[locale]/org/[orgId]/accounting/page.tsx`
- 📌 Needs:
  - iyzico payment integration
  - Subscription management
  - Invoice generation
  - Expense tracking database

### Board Calendar
- ⚠️ Partially working - fetches card due dates
- 📌 Location: `apps/web/src/app/[locale]/org/[orgId]/board/[boardId]/calendar/page.tsx`
- 📌 Needs: Better event management

### Real-time Updates
- 📌 WebSocket connection placeholder exists
- 📌 Location: `apps/web/src/hooks/use-realtime.ts`
- 📌 Needs: Proper Firestore real-time listeners or Socket.io

### User Registration
- 📌 Registration page exists but not fully functional
- 📌 Needs: User creation endpoint and email verification

### Notifications
- 📌 Component exists: `apps/web/src/components/notifications/notification-inbox.tsx`
- 📌 Needs: Backend integration

## 🔧 Development Notes

### API Endpoints (Firebase Functions)
All endpoints are in `functions/src/index.ts`:
- Authentication: none of its own - every endpoint except `/health` and `/seedDatabase` requires `Authorization: Bearer <Firebase ID token>`
- Boards: `/getBoards`, `/getBoard`, `/createBoard`, `/updateBoard`
- Lists: `/createList`, `/updateList`, `/deleteList`, `/reorderLists`
- Cards: `/getCards`, `/createCard`, `/updateCard`, `/deleteCard`, `/moveCard`
- Members: `/addCardMember`, `/removeCardMember`
- Attachments: `/uploadFile`, `/getCardAttachments`, `/updateCardAttachments`, `/removeCardAttachment`
- Organizations: `/getOrganizations`
- Employees: `/getEmployees`, `/createEmployee`, `/updateEmployee`, `/deleteEmployee`
- Clients: `/getClients`, `/createClient`, `/updateClient`, `/deleteClient`
- Utility: `/health`, `/seedDatabase` (emulator only)

### Important Files
- `apps/web/src/lib/api.ts` - API client for all backend calls
- `apps/web/src/lib/auth.ts` - NextAuth configuration
- `apps/web/src/lib/firebase.ts` - Firebase client configuration
- `AI_AGENT_GUIDELINES.md` - Important rules for development

## 📋 Next Steps Priority

1. **Test with emulators** - Verify all features work locally
2. **Complete Chat** - Implement real-time messaging
3. **Fix Calendar** - Connect to real card data
4. **Add Notifications** - Real-time notification system
5. **User Registration** - Complete signup flow

## 🔒 Security Notes

- Production Firebase credentials are NOT in the codebase
- Use environment variables for production deployment
- Never commit `.env.local` or sensitive files

## 📞 Repository

- **GitHub**: https://github.com/beraerr/spektif_agency

---

**Status**: Development mode with Firebase Emulators  
**Last Updated**: December 27, 2025
