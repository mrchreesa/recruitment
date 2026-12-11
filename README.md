# LOGO Recruitment — demo site

A UK recruitment agency site. Every form submission is saved to Postgres (Neon),
CVs go to private Vercel Blob storage, and the team gets an email alert. An admin panel
to work through submissions is next — see `docs/superpowers/specs/2026-11-27-admin-panel-design.md`.

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
```

`npm run build` produces a fully static export-able build (all 8 pages prerender).

## Pages

| Route | Purpose |
| --- | --- |
| `/` | Home — hero, dual-path split, stats, process, sectors, testimonials, employer band, FAQs |
| `/about` | Story, timeline, values, team, accreditations |
| `/job-seekers` | Benefits, process, sectors, rights explainer, testimonials, FAQs |
| `/upload-cv` | **Job seeker form** with CV drag-and-drop + sidebar |
| `/employers` | Pain/fix cards, process, the case for younger hires, **employer brief form**, FAQs |
| `/services` | Six services, temp vs temp-to-perm vs permanent comparison table |
| `/book` | **Booking form** with a live day picker and time slots |
| `/contact` | Routing cards, **contact form**, opening hours, illustrative office map |

## Admin panel (`/admin`)

Invite-only, no passwords: team members sign in with an emailed link (or a 6-digit code if a mail
scanner breaks the link). Set `ADMIN_BOOTSTRAP_EMAIL` to create the first admin, sign in, then add
everyone else from **Team**. Locally, sign-in emails are printed to the dev server log.

- **Today** (home): who needs a first call, with a response timer (24 working hours; Sundays and
  England & Wales bank holidays don't count — targets live in `src/lib/admin/response-time.ts`),
  follow-ups due (yours first), today's bookings, and a few weekly numbers.
- **Inbox** (`/admin/submissions`): every view, filter, search and the open record live in the URL.
  Search covers names, emails, refs, message text and phone numbers in any format. Tick rows to
  change status, assign or export them together; "Export to CSV" exports everything matching.
  Keys: `j`/`k` next/previous, `/` search, `Esc` close; on a record `a` assign to me, `s` status,
  `f` follow-up, `n` note.
- **Record**: call/email buttons, status (with close reason, and Undo), assignee, follow-up date,
  the answers, CV preview/download, other submissions from the same person, placements, notes and
  full history. Admins can **erase** a person (and their matching submissions) on request.
- **Saved views**: any combination of filters can be saved by name ("Save this view") and appears
  under **My views** in that person's sidebar.
- **Matching**: on an employer brief or registration, put job seekers forward to a shortlist and
  move them through Suggested → Sent to employer → Interview → Hired / Not taken (also visible
  from the candidate's side, as "Put forward to").
- **Placements**: added from a job seeker's record (marks them Placed); listed, filtered by month
  and employer, and exported from `/admin/placements`.
- **Calendar**: bookings by week; two at the same time are flagged.
- **Registrations** stay "Awaiting payment" until Stripe confirms (webhook at
  `/api/stripe/webhook`) or someone clicks "Mark as paid"; either way the team alert is sent then.
  The webhook matches registrations within the Payment Link's registration type by
  `client_reference_id`, then payer email. For employer sign-on, set `STRIPE_EMPLOYER_LINK_URL`
  and `STRIPE_EMPLOYER_LINK_ID` to the same £1,500 including VAT Payment Link before deploying.
  Without the replacement link, the registration page gives employers the office number.
  The £300 including VAT quarterly link is managed and shared separately in Stripe.
- **Team** and **Backups** (admins): add people, change roles, remove access; a full data backup is
  saved every Sunday (last 8 kept, in the private Blob store). Restore with
  `node scripts/restore-backup.mjs <file.json.gz>` into an empty database — it leaves out
  everyone who has been erased.

Security: `src/proxy.ts` only bounces visitors without a session cookie; every page, Server Action
and the CV route re-checks the session and the user's role (`src/server/auth/session.ts`).
CVs are streamed through `/admin/files/[id]` and each view is logged; exports and erasures are
logged too (counts and refs only, never personal details). `/admin` sends `noindex`, `no-store`
and a nonce-based Content Security Policy.

## Forms

Each form posts to the `submitForm` Server Action (`src/app/actions/submit.ts`), which runs
`handleSubmission` (`src/server/submissions/handle.ts`): honeypot → Turnstile → rate limit →
Zod validation (`src/lib/forms/schemas.ts`) → save → alert email (bookings include contact details;
other types only a name and link; registrations alert once paid). Registrations save first, then
redirect to Stripe with `client_reference_id` set to the submission ref.

CVs upload straight from the browser to a private Blob store via `/api/uploads/cv`; a daily cron
(`/api/cron/cleanup-cvs`) deletes uploads that never became a submission.

```bash
npm test             # Vitest — runs against an in-memory Postgres (PGlite)
npm run db:generate  # after editing src/server/db/schema.ts
npm run db:migrate   # applies migrations to DATABASE_URL (also runs before every build)
```

Settings are listed in `.env.example`. Locally nothing is required: without `DATABASE_URL` the
app uses a PGlite database in `.data/`, and email, Turnstile and CV uploads switch off.

| Form | Component | Fields |
| --- | --- | --- |
| Job seeker | `forms/job-seeker-form.tsx` | Name, phone, email, area, work type, availability, experience, shift chips, **CV upload**, message, consent |
| Employer | `forms/employer-form.tsx` | Company, contact, phone, email, location, staff type, headcount, urgency, contract type, message |
| Booking | `forms/booking-form.tsx` | Day, time slot, meeting type, name, company, email, phone, topic, message |
| Contact | `forms/contact-form.tsx` | Reason, name, email, phone, company, message |

The CV drop zone (`FileDrop`) accepts drag-and-drop or click-to-browse and shows the
chosen filename and size. The file is held in component state only — never uploaded.

## Design system

Tokens live in `src/app/globals.css` under `@theme` (Tailwind v4 — no config file).

| Token | Value | Role |
| --- | --- | --- |
| `grape` / `grape-deep` | `#6D28D9` / `#240A4D` | Primary, dark sections |
| `zest` | `#C4F542` | Primary CTA, highlights |
| `coral` | `#FF6B5B` | Accents, badges, alerts |
| `butter` | `#FFD166` | Fourth card tint |
| `bone` / `cream` | `#FDFCF8` / `#F6F1E7` | Page and alternate backgrounds |
| `ink` | `#14121A` | Text and the 2px borders everywhere |

Type: **Bricolage Grotesque** (display) + **Plus Jakarta Sans** (body), via `next/font`.

Custom utilities in the same file: `grain` (paper noise), `marker-zest` /
`marker-coral` (hand-drawn highlighter behind a word), `shadow-block*` (chunky offset
shadows), `fade-x` (marquee edge fade), `no-scrollbar`.

## Content & imagery

- Copy, stats, testimonials, sectors and FAQs are all in `src/lib/content.ts` — one file to edit.
- Brand name is the `BRAND` constant (`"LOGO"` placeholder) in that same file.
- Photography is served from the Unsplash CDN; the curated set is in `src/lib/images.ts`.
  For production, swap these for licensed or client-supplied photos.

## Notes before this goes live

- Forms need a backend (see above), plus spam protection and a virus scan on CV uploads.
- Privacy policy, cookie and modern slavery links in the footer are inert placeholders.
- The contact page map is an illustration, not a real map embed.
- Replace the `LOGO` wordmark, the `icon.svg` favicon, and `metadataBase` in
  `src/app/layout.tsx` with the real brand and domain.
