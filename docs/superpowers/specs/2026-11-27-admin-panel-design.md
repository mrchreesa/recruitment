# Admin panel for form submissions — design

**Date:** 2026-11-27
**Status:** Draft for approval

## 1. Intent

The site has five forms, and none of them saves anything yet. `FormShell` fakes a 1.1s submit and shows "Demo only". We want every submission saved, and we want a private admin panel where the client's small team **calls people back and follows them through to a placement**.

The panel is a lightweight CRM shaped like an inbox. Each submission arrives as **New**. A team member picks it up, calls the person, logs notes, sets a follow-up date if they need to call again, and moves it through stages. For job seekers, the end goal is **Placed**, and that's recorded as its own placement record.

The site promises job seekers "a consultant will call you back within 24 hours (Mon–Sat)". The panel should make that promise easy to keep: show what needs a first call and how long it's been waiting.

## 2. Goals, non-goals, anti-goals

**Goals**
- Every form submission is saved, including all fields and CV files, with nothing lost.
- A small team signs in safely and can **search, filter and work through** submissions.
- Each submission has a status, an assignee, a follow-up date, dated notes and a full history.
- Placements are saved as records (job seeker → employer, start date), so placements can be counted and filtered.
- A new-submission email alert goes to the team.
- It feels calm and fast enough for daily use, and works on a phone, because staff will call from their phones.

**Non-goals (v1)**
- Matching candidates to employer briefs, or tracking several candidates per brief (option B, deferred). The data model must not block it.
- Automatic deletion of data. Explicitly not wanted for now.
- Any email to the person who submitted (client decision: none for now).
- Booking-slot availability on the public site (client decision: the team sorts out clashes by hand).
- Integrations with other CRMs. The team doesn't use one.
- Dark mode, multiple languages, custom saved views per user (phase 4).

**Anti-goals** (failure even if it technically works)
- A form that loses data silently: CV uploads that fail, chip choices not captured, or spam filters that drop real people.
- Personal data or CVs reachable without signing in, through guessable URLs, or indexed by search engines.
- A generic grid of database rows that the client finds harder to use than their email inbox.
- Changing how the public forms look or feel, beyond what's needed to capture data.

## 3. Constraints

- **Next.js 16.3** (App Router, React 19.2, Tailwind 4). This Next has breaking changes, so read `node_modules/next/dist/docs/` before writing code. Specifically:
  - Middleware is now **`proxy.ts`** (`src/proxy.ts`, Node runtime). Use it only for optimistic, cookie-only auth redirects (`01-app/02-guides/authentication.md`).
  - Authorisation lives in a **Data Access Layer** called from every query and Server Action, not in the proxy.
  - Server Action bodies are **capped at 1 MB**. CVs (up to 10 MB) must not go through a Server Action (`01-app/02-guides/server-actions.md`).
- **Hosting: Vercel**, on Kristian's account. Hobby is fine while it's a demo. Before the client uses it for real business, it must move to **Pro**, because Hobby is non-commercial only. Vercel function request bodies are limited to about 4.5 MB.
- **Database: Neon Postgres, free plan, London region (aws-eu-west-2),** connected through the Vercel Marketplace integration. Free plan: 1 GB per project, about 100 CU-hours a month, hard caps with no overage charges. Expected use is a few MB.
- **CV storage: Vercel Blob, private store.** 1 GB on Hobby, more on Pro. Move to Cloudflare R2 (EU jurisdiction, 10 GB free) only if CVs grow past about 1 GB.
- **UK GDPR.** CVs and contact details are personal data. Data stays in the UK or EU where we can choose, access is logged, and there's a manual erasure path.
- The existing visual system lives in `src/app/globals.css` (tokens such as `ink`, `zest`, `grape`, `coral`, `cream`, `line`, and the display/body fonts) and `src/components/ui.tsx`.

## 4. Approaches considered

| Approach | Trade-offs |
|---|---|
| **A. Custom `/admin` inside this Next.js app** *(chosen)* | One codebase and one deploy. Fits the brand. The UX is shaped around calling people back (Today view, follow-ups, 24h timer). More to build than an off-the-shelf panel. |
| B. Payload CMS embedded in the app | Admin UI, auth, uploads and list filters out of the box. But generic UX, heavy for five forms, and compatibility with Next 16.3 is unverified. Making it inbox-like means fighting it. |
| C. Send submissions to Airtable / Google Sheets | Fastest to set up. But CVs sit in a third-party tool with weak access control, there's no proper audit trail, it doesn't feel like a product, and it gets costly as the team grows. |

Approach A was proposed and the client went ahead with it (statuses and notes needed, Vercel hosting, small team). Placement handling: **option A** (placement is a status plus its own small record), chosen by the client over option B (candidates linked to employer briefs).

## 5. Decisions made with the client

- Workflow: call back → track to placement. **Statuses, notes and follow-ups are needed.**
- Placements: option A, **stored as their own record** (job seeker, employer, start date, note).
- Hosting: Vercel. Database: **Neon**.
- Users: a small team. No existing CRM.
- **No automatic deletion** for now.
- **Bookings are followed up by hand.** Nothing is sent to the person automatically, and slot clashes aren't prevented.
- **No emails to people who submit** (for now). The only emails are alerts to the team.
- **No new lines on the public forms.** In particular, no consent line on the registration cards.
- **Accounts:** Kristian holds every account (Vercel, Neon, Resend, Cloudflare, Stripe) and manages them alone while the site is a demo. Kristian is the first and only admin until the client sends the team list.
- **Email:** alerts go to `support@thejobfather-partnership.co.uk`, sent from the `thejobfather-partnership.co.uk` domain.
- **Privacy policy:** the client will supply it later. It doesn't block building.

## 6. Architecture

```
Public form (client component)
   ├─ CV file ──► POST /api/uploads/cv (token route) ──► Vercel Blob (private)   [direct browser upload]
   └─ fields + blob pathname ──► Server Action submitForm(type, FormData)
                                     ├─ Turnstile verify, honeypot, rate limit
                                     ├─ Zod parse (shared schema per form type)
                                     ├─ INSERT submissions (+ files, activity "created")
                                     └─ after(): email alert via Resend
Admin (/admin/*, server components)
   proxy.ts ── optimistic cookie check ──► redirect to /admin/login
   DAL requireUser()/requireAdmin() ── in every query + Server Action
   Drizzle ──► Neon (London)
   CV view ──► route handler checks session, logs activity, streams/redirects to a short-lived Blob URL
```

### 6.1 Libraries (builder may substitute equivalents)

| Concern | Choice |
|---|---|
| ORM / migrations | `drizzle-orm` + `drizzle-kit`, `@neondatabase/serverless` driver |
| Validation | `zod`, one schema per form type, shared by client and server |
| Auth | `better-auth` (Drizzle adapter, magic link via Resend, optional passkeys) |
| Files | `@vercel/blob` (private store; client upload with a server-issued token) |
| Email | `resend` (+ `react-email` for templates). Needs a verified sending domain. |
| Spam | Cloudflare Turnstile (free) + honeypot + per-IP rate limit (stored in Postgres) |
| Admin UI | shadcn/ui (Radix) on Tailwind 4, `@tanstack/react-table`, `cmdk`, `sonner`, `date-fns` |
| URL state | `nuqs`, so filters, search, sort and open record are in the URL and can be shared or bookmarked |
| Tests | Vitest (schemas, DAL, actions), Playwright (submit → appears in admin) |

## 7. Data model (Postgres via Drizzle)

Common fields go in typed columns so they can be filtered, searched and sorted. Every field also goes in `payload` (JSONB), so a form can change without breaking old rows.

**`submissions`**
| column | notes |
|---|---|
| `id` uuid pk | |
| `ref` text unique | Short readable reference, e.g. `JS-0142`, for phone and email use |
| `type` enum | `job_seeker`, `employer_brief`, `booking`, `contact`, `candidate_registration`, `employer_registration` |
| `status` enum | see §7.1 |
| `assignee_id` → users, nullable | |
| `follow_up_at` timestamptz, nullable | When to call next. Drives the "Due" views. |
| `name`, `email` (lowercased), `phone` (normalised UK/E.164 + raw), `company` nullable | |
| `location`, `sector` nullable | `location`; `workType` or `staffType` |
| `scheduled_for` timestamptz, `meeting_type` nullable | Bookings only. Built from the day and slot in Europe/London time. |
| `payload` jsonb | All submitted fields, keyed by field name, plus `labels` snapshot (question text at submit time) |
| `schema_version` int | |
| `consent_at` timestamptz, `consent_text` text | Records what they agreed to |
| `source_path`, `referrer`, `utm` jsonb | Where they submitted from |
| `ip_hash` text | Salted hash, used only for rate limiting |
| `search` tsvector, generated | Name, email, phone, company, ref, message and experience (English config) |
| `created_at`, `updated_at`, `last_activity_at` | |

Indexes: `(type, status, created_at desc)`, `(assignee_id)`, `(follow_up_at)`, GIN on `search`, `lower(email)`, `phone_normalised`, and a trigram index on `name` (pg_trgm) for partial-name search.

### 7.1 Statuses

One shared pipeline, with a filtered list per type:

`New → Tried calling → Contacted → In progress → Placed* | Closed`, with **Archived** as a hidden end state.

- `Placed` is only valid for `job_seeker` and `candidate_registration`. It's set automatically when a placement is added (it can't be chosen by hand without adding a placement).
- `Closed` takes an optional reason: Not suitable, No response, Duplicate, Spam, Other.
- Registrations start as `Awaiting payment`. Staff can **Mark as paid** by hand, which moves the row to `New`. From phase 3, a Stripe webhook does this automatically. `Awaiting payment` rows show only in the Registrations list (with their own filter). They're left out of Today, the New counts and alert emails until they're paid. *(my call)*
- **Placements belong to a person, not a row.** A placement can be added from a `job_seeker` or a `candidate_registration` row, and it's stored once. All the counts come from the `placements` table, never from statuses, so one person with two rows is never counted twice. Adding a placement sets `Placed` on the row it was added from, and the matching rows show it under "Also from this person". *(my call)*
- Every change writes to `activity`.

**`notes`** — `id`, `submission_id`, `author_id`, `body` (plain text, links detected), `created_at`, `edited_at`. Authors can edit their own notes for 15 minutes; after that notes are permanent (history must be trustworthy).

**`placements`** — `id`, `submission_id` (job seeker) → submissions, `employer_name` text, `employer_submission_id` → submissions nullable (optional link to an employer brief or registration; this is the hook for option B later), `sector`, `start_date` date, `end_date` date nullable, `rotation` text nullable, `note`, `created_by`, `created_at`. A job seeker can have several placements over time.

**`files`** — `id`, `submission_id`, `blob_pathname`, `original_name`, `content_type`, `size_bytes`, `created_at`.

**`activity`** — `id`, `submission_id` nullable, `actor_id` nullable (null = system), `kind` (`created`, `status_changed`, `assigned`, `follow_up_set`, `note_added`, `placement_added`, `cv_viewed`, `exported`, `erased`, `user_invited`, `user_removed`, `signed_in`), `data` jsonb, `created_at`. This is both the per-record timeline and the audit log. It is append-only from the app.

**Auth tables** — as generated by Better Auth (`user`, `session`, `account`, `verification`) plus `user.role` (`admin` | `staff`) and `user.disabled_at`.

**`rate_limits`** — `key`, `window_start`, `count` (or equivalent).

## 8. Public form changes (data capture)

These are needed before anything else, because today some answers never reach the form's data:

1. **`ChipGroup`** gets a `name` prop and renders a hidden `<input>` per selected chip, so the choices are submitted. Needed for contact `reason`, booking `meetingType` and `topic`, and job seeker `rotation[]`.
2. **Booking** day and slot render as hidden inputs (`day` = ISO date, `slot` = label). The server turns them into `scheduled_for` in Europe/London.
3. **`FileDrop`** uploads the file straight to Vercel Blob as soon as it's chosen, with a progress bar and retry. It stores the returned pathname in a hidden input. The token route allows only `pdf/doc/docx/rtf/txt` up to 10 MB, random pathnames, private access. The submit button waits while an upload is in progress. If the upload fails, the user sees it and can still submit without a CV (we never lose the lead because of a file).
4. **`FormShell`** takes a `type` and calls the `submitForm` Server Action. It uses `useActionState`. The success screen appears **only after the save is confirmed**. The "Demo only" line is removed. On-screen messages for each form:

   | Form | Success title | Success message |
   |---|---|---|
   | Booking | Thanks, we've got your booking. | One of the team will be in touch shortly to confirm your call. *(replaces the calendar-invite / dial-in promise)* |
   | Job seeker | Nice one — that's in. *(unchanged)* | A consultant will call you back within 24 hours (Mon–Sat)… *(unchanged)* |
   | Employer brief | Brief received. *(unchanged)* | A consultant will call you back during office hours… *(unchanged)* |
   | Contact | Message sent. *(unchanged)* | We reply to everything within one working day… *(unchanged)* |
   | Any form, save failed | Sorry — that didn't send. | Please try again, or call us on {phone}. Nothing you typed is cleared. |
   | Any form, rate-limited | Too many attempts. | Please wait a few minutes and try again, or call us on {phone}. |

   The registration cards have no on-screen success message, because they send people to Stripe. Stripe shows its own confirmation. If saving the registration fails, the card shows the error message above instead of redirecting.
5. **Registration cards** save a `*_registration` submission (status `Awaiting payment`) before redirecting to the Stripe Payment Link. The submission `ref` is added to the link as `client_reference_id`, alongside the existing `prefilled_email`, so the phase 3 webhook can match the payment to the exact row.
6. No visible fields or lines are added to any public form. `consent_at` / `consent_text` stay empty for registrations.
7. Every form gets an invisible Turnstile widget and a honeypot field. Turnstile runs on Cloudflare's servers. The site must not show a cookie banner just for this; check this when building.

**Server side** (`submitForm`): verify Turnstile → check honeypot (pretend success if it's filled) → rate limit (e.g. 5 per IP-hash per 10 min, then a soft error) → Zod parse → one transaction inserting submission, files and activity → `after()` sends the alert email. Validation errors come back per field.

**Orphaned CVs** (uploaded, then the form was abandoned): a daily Vercel Cron deletes Blob objects older than 24h that no `files` row points to. This only tidies files that never became a submission. It is not automatic deletion of submissions.

## 9. Admin panel — UX

### 9.1 Layout

```
┌──────────────┬───────────────────────────────────────────────────────────┐
│ JobFather    │  ⌘K Search people, refs, phone…        [+ Filters]  Kim ▾ │
│ ADMIN        ├───────────────────────────────┬───────────────────────────┤
│              │ Job seekers · New (12)   ⇅ age │ Jordan Okafor   JS-0142   │
│ ◉ Today      │ ───────────────────────────── │ [New ▾] [Kim ▾] [📅 —]    │
│ ○ All        │ ● Jordan Okafor  Croydon  2h  │ 📞 07700 900123  ✉ email  │
│              │   Warehouse · Immediately     │ ───────────────────────── │
│ Job seekers 12│ ● Amara B.      Sutton  19h⚠ │ Answers                   │
│ Employers   3│   Care · Within 1 week        │  Area: Croydon            │
│ Bookings    2│ ○ Lee Chan      Brixton  2d   │  Work: Warehouse…         │
│ Contact     5│   …                           │  Rotation: 3 hrs × 3 days │
│ Registrations│                               │ CV  [preview] [download]  │
│ ───────────  │                               │ Also from this person (1) │
│ Placements   │                               │ ───────────────────────── │
│ Calendar     │                               │ Notes & history           │
│ Team (admin) │                               │ [Write a note…]  [+ Placement] │
└──────────────┴───────────────────────────────┴───────────────────────────┘
```

- **Sidebar:** Today, All, one entry per type with a count of New, then Placements, Calendar, and Team (admins only).
- **List and detail side by side** on desktop (the open record is a URL param, so links can be shared). On mobile, the detail opens as a full page with large **Call** and **Email** buttons (`tel:`/`mailto:`).
- **Today** (home): *Needs a first call* (New, oldest first, with a response timer); *Follow-ups due* (today and overdue, mine first); *Today's bookings*; small stat strip (new this week, contacted rate, placements this month).

**Response timer** *(my call; the client can adjust the targets in one config file)*: clock hours in Europe/London time, with Sundays and England & Wales bank holidays skipped (from the gov.uk bank-holidays JSON, cached). Targets per type:

| Type | Target | Matches the site's promise |
|---|---|---|
| Job seeker | 24h | "call you back within 24 hours (Mon–Sat)" |
| Contact | 1 working day | "within one working day" |
| Employer brief | 1 working day | "during office hours" |
| Registration (paid) | 1 working day | — |

Amber at 80% of the target, red once it's passed. Bookings aren't in "Needs a first call", because they already have a time. They show under *Today's bookings*.

### 9.2 List

- Columns change per type, keeping the most useful fields: job seekers show area, work type and availability; employers show company, staff type, headcount and urgency; bookings show date/time and meeting type; contact shows reason and the first line of the message.
- Every row shows name, status pill, assignee avatar, age and follow-up date.
- Filters appear as removable chips: status, assignee (incl. "Unassigned" / "Mine"), date range, area, sector, has CV, follow-up due. They're stored in the URL, so filtered views can be bookmarked.
- Search uses Postgres full text plus trigram matching on name, email, phone (normalised, so "07700 900123" and "+447700900123" both match), company, ref and message.
- Server-side pagination (50 per page) and sorting.
- Bulk actions: set status, assign, export CSV.
- Keyboard: `j/k` move, `Enter` open, `/` or `⌘K` search, `a` assign to me, `s` change status, `n` new note, `f` follow-up.
- Empty states are friendly and specific ("No one's waiting for a call. Nice.").

### 9.3 Detail

- **Header:** name, ref, type badge, received time (relative, with the exact time on hover). Status, assignee and follow-up are inline controls. Changes save immediately with an optimistic update, a toast and undo.
- **Answers:** all fields in form order, labelled with the question text saved at submit time.
- **CV:** PDFs preview inline. DOC/DOCX files download. Every view or download is checked against the session and logged. Files are never served from a public URL.
- **Also from this person:** other submissions with the same email or phone (for example, a contact message and then a job seeker form). The person can then be read as one story without merging records.
- **Notes & history:** one timeline mixing notes and system events ("Kim changed status to Contacted · 3:12pm"). The note box is at the top.
- **Add placement** (job seekers): employer (type to search existing employer submissions, or free text), start date, rotation, note → sets status to Placed.
- **Admin-only "Erase this person"** *(my call on scope)*:
  - It lists every submission matching the email or phone (the "Also from this person" set), all ticked, so the admin can untick any that aren't the same person. The admin confirms by typing the name.
  - It hard-deletes those submissions plus their notes, placements, files and activity rows, and deletes the CV objects from Blob.
  - Placements at other people's records that link to an erased employer submission keep their `employer_name`, and the link is set to null (`ON DELETE SET NULL`).
  - It writes one `erased` activity row with no `submission_id`, holding only the refs and who erased them. The refs also go in an `erasures` table (see §10, backups).

### 9.4 Other screens

- **Placements:** a table of all placements (candidate, employer, sector, start date, placed by), filterable by month and employer, exportable.
- **Calendar:** week view of bookings. Two bookings in the same slot are highlighted.
- **Team:** admins invite by email, change role, disable users. There is no public sign-up.
- **Login:** email magic link. Passkeys are optional after first sign-in.

### 9.5 Visual direction

- Reuse the site's fonts and colour tokens so it feels like the same brand, but **calmer and denser**: thin `line` borders and soft surfaces instead of the public site's chunky 2px ink borders and block shadows.
- Status colours come from the brand palette:

  | Status | Colour |
  |---|---|
  | New | zest |
  | Tried calling | butter |
  | Contacted / In progress | grape tints |
  | Placed | green-leaning zest |
  | Closed | grey |
  | Overdue | coral |

  Every status also has a text label (never colour alone) and meets WCAG AA contrast.
- 14px base size in tables and 15–16px in the detail panel. Subtle motion only (150ms), respecting `prefers-reduced-motion`.
- Light theme only in v1.

## 10. Security and privacy

- **Auth:** Better Auth, invite-only, magic-link sign-in. Session cookies are `HttpOnly`, `Secure` and `SameSite=Lax`, idle timeout about 12h. Sign-in attempts are rate-limited.
- **Authorisation:** `proxy.ts` matcher `/admin/:path*` redirects to login if there's no session cookie. This is optimistic only. `requireUser()` / `requireAdmin()` in the DAL (`src/server/dal.ts`, using `server-only`) wraps every query, Server Action and route handler. Admin-only actions are team management and erase. Staff can do everything else, including CSV export, which is logged (my call).
- **Server Actions:** every action re-checks auth and validates input with Zod. Mutations call `refresh()` or revalidate (per the Next 16 docs).
- **Headers:** `X-Robots-Tag: noindex` and `Cache-Control: private, no-store` on `/admin` and the CV route. Disallow `/admin` in `robots.ts`. Add a CSP for admin pages (see `01-app/02-guides/content-security-policy.md`).
- **Secrets** in Vercel env vars only: `DATABASE_URL`, `BLOB_READ_WRITE_TOKEN`, `BETTER_AUTH_SECRET`, `RESEND_API_KEY`, `TURNSTILE_SECRET_KEY`.
- **Email alerts** are sent with Resend from `notifications@thejobfather-partnership.co.uk` to `support@thejobfather-partnership.co.uk`. The domain is verified in Resend through DNS records. *(my call: a separate "from" address, so alerts aren't from and to the same mailbox, which spam filters dislike)* Reply-To is set to the submitter's email, so the team can reply directly. Recipients live in one env var (`ALERT_EMAIL_TO`), so more can be added later. Alerts contain type, name, ref and a link to the panel, never the full answers or the CV. This keeps personal data out of inboxes. **Exception:** booking alerts include what the team needs to confirm the booking without opening the panel: name, phone, email, date/time, meeting type and topic. Bookings are followed up by hand, so this was a deliberate choice.
- **Audit:** CV views, exports, erasures, invites and sign-ins all go to `activity`. **Rule:** `activity.data` holds only ids, enum values and dates (for example `{from: "new", to: "contacted"}`), never names, emails, phone numbers or note text. Then erasure doesn't have to scrub history.
- **Backups:** Neon's free restore window is short. Add a weekly `pg_dump` (GitHub Action or Vercel Cron) to a private Blob path, keeping the last 8. Erased people stay in backups for up to 8 weeks. That's acceptable if the privacy notice says so, and the backups are treated as "beyond use". Any restore must replay the `erasures` table (refs plus normalised email/phone hashes) before the data is used again. *(my call)*
- **Sign-in fallback:** magic link, plus an emailed 6-digit code (Better Auth email OTP) for when links are mangled by mail scanners, plus optional passkeys. An admin can re-send an invite. *(my call)*
- **Client to-do (not code):** update the privacy notice to name the processors (Vercel, Neon, Resend, Cloudflare Turnstile) and explain how long data is kept (currently "until you ask us to delete it").

## 11. Delivery phases

1. **Capture:** Neon + Drizzle schema and migrations, Zod schemas, form fixes (§8), CV upload, `submitForm`, alert emails, Turnstile, rate limit. *The site is collecting real data at the end of this phase, even before the panel exists.*
2. **Admin core:** auth and team invites, layout, list with search, filters and pagination, detail, status/assign/follow-up/notes, timeline, CV viewing, audit.
3. **Workflow:** Today view with response timers, placements, calendar, bulk actions, CSV export, erase, backups, and the Stripe webhook (`checkout.session.completed`, matched by `client_reference_id`, falling back to email) that marks registrations paid.
4. **Later:** saved views, option B matching, the `/privacy` page once the client sends the text (can land any time).

Each phase is deployable on its own. Neon branching gives every Vercel preview deployment its own database copy.

**Status (2026-11-27):** phases 1–3 are built, plus saved views and option B matching (a shortlist of candidates per employer brief, with stages) from phase 4. `/privacy` is waiting for the client's text. Builder's calls along the way: hand-built components on the site's tokens instead of shadcn/TanStack; backups are a JSON snapshot taken by a Vercel Cron (no `pg_dump` binary on Vercel) with `scripts/restore-backup.mjs`; the Stripe webhook only counts a payment for the registration type its Payment Link sells.

## 12. Client answers and what's still outstanding

All the questions have been answered (2026-11-27); see §5. Still to come, and none of it blocks building:

- **Privacy policy text:** the client will send it later. When it arrives, add `/privacy` and link the footer "Privacy policy" text, which is currently a plain span. **Risk:** until then, the consent lines point to a page that doesn't exist. Fine for the demo, but it must be in place before real CVs are collected from the public.
- **Team list and admin roles:** the client will send it later. Kristian invites them from the Team screen.
- **Vercel Pro:** upgrade when the site goes from demo to real use.

## 13. Left to the builder

- Exact component breakdown, file layout under `src/app/admin` and `src/server`, and whether the detail panel uses a search param or intercepting/parallel routes.
- Exact copy, icons and empty-state wording.
- Phone normalisation library (`libphonenumber-js` suggested).
- Whether the PDF preview uses the browser's built-in viewer (iframe from the authenticated route) or `pdf.js`.
- Confirm that Vercel Blob **private** stores support browser client uploads. If not, upload through a route handler (fine below about 4.5 MB) or switch to R2 presigned uploads.
