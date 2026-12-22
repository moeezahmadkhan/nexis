# Nexis – Features and Testing Checklist

This document lists features (from the README and codebase) and what you need for **proper testing** of each.

---

## 1. Architecture (from README)

| Component   | Tech           | Port (local) | Role |
|------------|----------------|--------------|------|
| **Backend** | NestJS         | 8000         | Auth, API, DB, integrations |
| **Frontend** | React + Vite   | 8080         | Web UI |
| **MLend**   | FastAPI (Python) | 5000       | ML inference, deal parsing, scoring, summaries |

**For testing:** All three must be running; backend needs Postgres; frontend needs `VITE_API_URL` pointing to backend (e.g. `http://localhost:8000/api` for local).

---

## 2. Authentication

| Feature | Backend route / behaviour | How to test | Notes for proper testing |
|--------|----------------------------|-------------|---------------------------|
| **Email/password login** | `POST /api/auth/login` | Login page → email + password | Works on any origin (localhost, IP, nexis.example.com). |
| **Email/password signup** | `POST /api/auth/signup` | Signup page → create account | Same as above. |
| **Google Sign-In** | `POST /api/auth/google` | “Continue with Google” | **Requires** origin in Google Cloud **Authorized JavaScript origins** (e.g. `https://nexis.example.com`, `https://www.nexis.example.com`). **Does not work** on bare IP (e.g. `http://34.69.63.224`) – Google rejects IPs. |
| **Forgot password** | `POST /api/auth/forgot-password` | Forgot password link → email | Needs mail configured (MAIL_USER, MAIL_PASS) in backend. |
| **Reset password** | `POST /api/auth/reset-password` | Link from email → new password | Same mail requirement. |
| **Change password** | `POST /api/auth/change-password` | In-app (logged in) | JWT required. |

**Test accounts (if seeded):**  
- `test@founder.com` / `test@investor.com` / `test@cofounder.com` / `test@admin.com` – password often `password123` (see `backend/scripts/reset-test-passwords-pg.ts` and similar). Use these for **email/password** testing when available.

---

## 3. Deals & pitch decks

| Feature | What it does | How to test | Notes |
|--------|----------------|-------------|--------|
| **Deals list** | List deals for the user | After login → Deals (sidebar) | Backend: `GET /api/deal`. |
| **Deal detail** | Single deal view (overview, dataroom, analytics) | Click a deal → Overview / Dataroom / Analytics tabs | Backend: `GET /api/deal/:id`, pitch-deck, stats. |
| **Upload pitch deck** | Upload PDF/deck for a deal | Founder: deal → upload or “New deal” flow | Backend: upload endpoints; MLend used for parsing. |
| **Unverified decks** | Decks pending verification | Sidebar → “Deals Pending Verification” | Backend: `GET /api/pitch-deck/unverified/founder` (or investor). |
| **Deal scoring (AI)** | ML-based deal score | Deal detail → score / “View breakdown” | Needs **MLend** running; backend calls MLend. |
| **Deal completeness** | Completeness view | Deal detail → “View Completeness” | Backend + optional MLend. |
| **Summarize deal** | AI summary of deal | Deal detail → summarize action | MLend. |

**For proper testing:**  
- Backend + **MLend** running.  
- At least one **founder** and one **deal** (with or without pitch deck).  
- Test with founder (upload, verify) and investor (view, score) if you have both roles.

---

## 4. Dataroom

| Feature | What it does | How to test | Notes |
|--------|----------------|-------------|--------|
| **Dataroom inline preview** | Embed or link to dataroom | Deal detail → Dataroom tab | Backend: `GET /api/deal/:dealId/dataroom/access`. If no dataroom URL configured, returns `has_access: false` (no 400). |
| **Sync dataroom with Nexis** | Founder sets Drive folder URL | Dataroom tab → “Sync your dataroom” → paste Drive folder URL → Save | Backend + Drive API; needs **Google credentials** (e.g. service account or OAuth) and Drive folder ID. |
| **Request dataroom access** | Investor requests access | Dataroom tab → “Request access” | Backend: `POST /api/deal/:dealId/dataroom/request-access`; may send email to founder. |

**For proper testing:**  
- **Founder:** Set a Google Drive folder URL (link-readable) so dataroom/access can succeed for that deal.  
- **Investor:** Request access and (if implemented) check email/notifications.

---

## 5. Connections

| Feature | What it does | How to test | Notes |
|--------|----------------|-------------|--------|
| **Request connection** | Send connection request | Connections → request | Backend: `POST /api/connections/request`. |
| **Incoming requests** | List incoming | Connections → Incoming | `GET /api/connections/incoming`. |
| **Sent requests** | List sent | Connections → Sent | `GET /api/connections/sent`. |
| **Accept / decline** | Accept or decline a request | Incoming → Accept or Decline | `POST /api/connections/:id/accept`, `POST /api/connections/:id/decline`. |
| **Active connections** | List active | Connections → Active | `GET /api/connections/active`. |

**For proper testing:**  
- Two users (e.g. investor + founder or two investors); one sends request, other accepts/declines.

---

## 6. Messages

| Feature | What it does | How to test | Notes |
|--------|----------------|-------------|--------|
| **Send message** | Send message in a connection | Connections / deal context → message | Backend: `POST /api/messages`. |
| **List messages** | Messages for a connection | Open conversation | `GET /api/messages/:connectionId`. |
| **Mark read** | Mark messages read | Open conversation | `POST /api/messages/:connectionId/read`. |

**For proper testing:**  
- Two users with an active connection; send messages and check list/read state.

---

## 7. Stats & analytics

| Feature | What it does | How to test | Notes |
|--------|----------------|-------------|--------|
| **Stats (general)** | Aggregated stats | Stats page / dashboard | Backend: `GET /api/stats`, `POST /api/stats/export`. |
| **Founder dashboard** | Founder-specific analytics | Founder → Stats / Analytics | Backend: `GET /api/stats/founder/dashboard`. |
| **Deal analytics** | Per-deal analytics | Deal detail → Analytics tab | Backend + possibly MLend. |

**For proper testing:**  
- Log in as founder and as investor; open Stats and deal-level Analytics.

---

## 8. Sectors & classification

| Feature | What it does | How to test | Notes |
|--------|----------------|-------------|--------|
| **Sector options** | List sectors (e.g. for filters/forms) | Any form that uses sectors | Backend: `GET /api/sector/options`. |
| **LLM context** | Sector context for ML | Used by MLend/backend | `GET /api/sector/llm-context`. |
| **Suggest sector** | Suggest sector (e.g. for a startup) | Sector suggest flow | `POST /api/sector/suggest`. |
| **Admin sector suggestions** | Approve/reject sector suggestions | Admin → sector suggestions | `GET /api/sector/suggestions`, `POST .../approve`, `POST .../reject`. |

**For proper testing:**  
- Sectors are seeded (e.g. `npm run migrate-and-seed:prod` or seed script).  
- Admin role for approve/reject (e.g. `test@admin.com` if present).

---

## 9. Investor-specific (thesis, swipe, recommend)

| Feature | What it does | How to test | Notes |
|--------|----------------|-------------|--------|
| **Investor deals list** | Deals for investor (e.g. recommended) | Investor → Deals / Explore | Backend: `GET /api/investor-deals/:userId`, swipe/recommend endpoints. |
| **Thesis** | Investor thesis (sectors, stage, etc.) | Investor profile / onboarding | `GET /api/investor-deals/:userId/thesis`. |
| **Recommend deals** | Get recommendations for investor | Investor → recommend | `POST /api/investor-deals/:userId/recommend`. |
| **Swipe / skip / add** | Skip or add deal | Swipe UI (if present) | `POST .../skip`, `POST .../add`. |

**For proper testing:**  
- User with **investor** role; complete thesis if required; call recommend and check deals; use skip/add if UI exists.

---

## 10. User & profile

| Feature | What it does | How to test | Notes |
|--------|----------------|-------------|--------|
| **Me** | Current user info | After login (profile/header) | `GET /api/user/me`. |
| **Profile** | View/edit profile | Profile page | `GET /api/user/:id`, `POST /api/user` (update). |
| **Public profile** | Another user’s public profile | Links from connections/deals | Public profile page. |
| **User management (admin)** | List/manage users | Admin → User management | Backend: `GET /api/user`, `POST /api/user/admin` (if present). |

**For proper testing:**  
- Log in as different roles (founder, investor, admin); open Profile and (as admin) User management.

---

## 11. Startup & pitch deck (backend-only)

| Feature | What it does | How to test | Notes |
|--------|----------------|-------------|--------|
| **Create startup** | Create startup entity | Signup/onboarding or “New deal” | `POST /api/startup`. |
| **Get startup** | Get startup by id | Deal detail / profile | `GET /api/startup/:id`. |
| **Upload (start, complete, local, link)** | Multi-step upload, local upload, link | Upload pitch deck flow | Various `POST /api/pitch-deck/upload-*`, `upload-link`. |
| **Invite founder / accept invite** | Invite co-founder; accept | Deal → invite founder; invitee accepts | `POST /api/pitch-deck/:id/invite-founder`, `accept-invite`. |
| **Verify deal** | Mark deal verified | Founder / admin | `POST /api/pitch-deck/:id/verify`. |
| **Score (trigger AI)** | Trigger AI scoring | Deal → score | `POST /api/pitch-deck/:id/score`; uses MLend. |
| **Provision dealroom** | Create/link dealroom | Deal → provision dealroom | `POST /api/pitch-deck/:id/provision-dealroom`. |
| **Dataroom sync** | Sync dataroom from Drive | Backend/cron or manual | `POST /api/dataroom-sync-log/run`, etc. |

**For proper testing:**  
- **MLend** running for score/summary.  
- **Google** (Drive/Sheets) configured if you test dealroom/sync.  
- Founder flow: create deal → upload → verify → (optionally) provision dealroom and set dataroom URL.

---

## 12. What you need for “proper testing” (summary)

| Requirement | Purpose |
|-------------|---------|
| **Backend + Frontend + MLend** running | Full app and AI features. |
| **Postgres** with DB created and migrated | Backend persistence. |
| **Seeded data** (sectors, optional test users) | Sectors; quick login with test@founder.com etc. |
| **Test users** (founder, investor, admin) | Test role-specific flows (deals, connections, stats, admin). |
| **Google OAuth** (Authorized JavaScript origins) | **Google Sign-In** – only works on **domains** (e.g. `https://nexis.example.com`), **not** on raw IP. |
| **Mail config** (MAIL_USER, MAIL_PASS) | Forgot password, reset password, and any email notifications. |
| **OpenAI API key** (in MLend) | Deal parsing, scoring, summaries. |
| **Google Drive/Sheets** (if testing dataroom/sync) | Dataroom sync and Drive-backed features. |

---

## 13. Quick test flow (minimal)

1. **Services:** Backend (8000), Frontend (8080), MLend (5000), Postgres.
2. **Login:** Email/password with a test user (e.g. `test@founder.com` / `password123` if seeded).
3. **Deals:** Open Deals → open one deal → check Overview, Dataroom, Analytics.
4. **Dataroom:** As founder, set “Sync your dataroom” URL (or confirm “Not set” and request access as investor).
5. **Google Sign-In:** Only on **https://nexis.example.com** (or your domain), not on `http://34.69.63.224`.

---

## 14. Test accounts (reference)

If you use the reset/seed scripts, these often exist:

- **test@founder.com** – password `password123` (founder).
- **test@investor.com** – password `password123` (investor).
- **test@cofounder.com** – password `password123` (co-founder).
- **test@admin.com** – admin (password may be set by create-test-admin or reset script).

Check `backend/scripts/reset-test-passwords-pg.ts` and similar for the exact list and passwords. For **proper testing**, ensure at least one founder and one investor exist and you know their passwords.
