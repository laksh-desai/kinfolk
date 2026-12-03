# Launch runbook — from "works on Render's URL" to "ATS's domain, for real"

Written 2026-11-25 as a hand-off. Each step says who can do it (a browser agent, or only a
person with the account password), what to do, and how to know it worked. Do them in order;
the dependencies are real (email needs the domain, production mode needs email and storage).

The service: Render web service **kinfolk** (`srv-dalid265vjqs73fh15ag`, `https://kinfolk-rc34.onrender.com`),
Oregon, paid plan, database `kinfolk-preview-db` (paid). Repository `laksh-desai/kinfolk` on GitHub,
branch `main`. `docs/DEPLOY.md` explains how the deployment is put together; this file is only the
list of what remains.

State on 2026-12-02:
- `main` is pushed and Render is serving commit `e15b50d` (M12–M14: the photo-upload fix, CI, the
  bundle budget, search, the printable PDF, …). The first push failed to build because
  `@fastify/compress` was locked but missing from `apps/api/package.json`; `1751777` fixed it.
- The site is live at **https://ats.myloving.family** (steps 4 and 6 done on 2026-12-02).
- Render environment has `WEB_URL=https://ats.myloving.family`, `API_URL` (still the onrender URL), no `RECORDS_PASSPHRASE` (removed 2026-12-02 by the owner: members of a tree are colleagues), `SEED_EMAIL`, `SEED_PASSWORD`, no `ALLOW_DEV_ADAPTERS` (production mode since 2026-12-02),
  `LOCAL_STORAGE_DIR=/var/data/storage` and `LOCAL_STORAGE_PERSISTENT=true` on a 1 GB disk, no `S3_*`, `SMTP_URL` (Resend) and `MAIL_FROM=Kinfolk <no-reply@ats.myloving.family>`, no `SIGNUP_ALLOWLIST` (anyone may sign up — intended).
- The start command is `cd apps/api && exec node --import tsx src/server.ts`, so a deploy's stop
  signal reaches the server and it finishes requests in flight (the log says "Stopped cleanly.").
- CI is green on `main` and Render deploys only after checks pass (set 2026-11-25). Step 1 is done.
- DNS for `myloving.family` is at Spaceship (Spaceship nameservers). The domain also carries
  Microsoft 365 mail (root `MX`, SPF `TXT`, `autodiscover`) and a separate site on `dev`: leave
  those records alone.

---

## 1. Push, and watch CI

**Who:** anyone with push rights (the laptop's git credentials work; `gh` is not installed).

1. Done on 2026-11-25: `main` is pushed and deployed. For any later push, `git status` must be
   clean, then `git push origin main`.
2. Open https://github.com/laksh-desai/kinfolk/actions. The workflow **CI** runs two jobs,
   *check* (lint, unit/API/web tests, web build, bundle budget) and *Playwright*. Both have passed on
   Windows locally; this is their first run on Linux. If one fails, read the log before changing
   anything:
   - API tests start an embedded Postgres from `node_modules`; the Linux binary is in the lockfile.
     A failure to start usually means the runner image; retry once before digging.
   - Playwright: `pnpm exec playwright install --with-deps chromium` is in the job. A timeout on
     the 500-person test is load, not code — re-run the job.
3. Render deploys each push on its own (trigger is still "commit"). `e15b50d` is **Live** at
   https://dashboard.render.com/web/srv-dalid265vjqs73fh15ag and `/api/health` answers.
4. Verified on 2026-11-25 (a photo uploaded on the live site, then removed). To repeat: sign in as the demo account, open a person, upload a
   photo *without* having opened any public record first. It must succeed. (Before this deploy it
   failed with "Enter the passphrase for public records first.")
5. Only once CI is green: Render → the service → **Settings → Build & Deploy → Auto-Deploy** →
   **After CI Checks Pass**. From now on a failing commit never reaches the site.

Done when: Actions shows both jobs green, Render shows the new commit live, a photo uploads.

## 2. `.env.example`

**Done on 2026-11-25** (`e15b50d`). The file lists every variable the API reads, and
`apps/api/src/lib/env.test.ts` fails if a variable is added to `env.ts` without being added here.

## 3. File storage — a Render disk

**Done and verified on 2026-11-25 (ADR 044):** a test photo survived a redeploy. The steps below
record what was set, in case the service is ever rebuilt.

**Decided on 2026-11-25 (ADR 044):** uploads go on a 1 GB persistent disk attached to the service,
not on Cloudflare R2. No extra account; about $0.25 a month on the Render bill.

1. Render → service → **Disks** → add a disk: name `kinfolk-uploads`, mount path `/var/data`, 1 GB.
2. Render → **Environment**: `LOCAL_STORAGE_DIR=/var/data/storage`, `LOCAL_STORAGE_PERSISTENT=true`.
3. Verify: the boot log no longer lists "object storage" among the stand-ins; upload a photo;
   deploy again (Manual Deploy → Deploy latest commit); the photo is still there.

Each deploy now stops the old version before starting the new one: about half a minute offline.
The disk can be enlarged later, never shrunk. Render snapshots it daily.

## 4. The domain

**Done on 2026-12-02.** `ats.myloving.family` is a `CNAME` to `kinfolk-rc34.onrender.com` at
Spaceship (it replaced an old `A` record to `62.146.229.66`, an unused server; putting that value
back undoes it). Render shows the domain verified with a certificate. What follows is how it was
done, for the next hostname.

**Who:** ATS buys; anyone can do the DNS once it exists.

1. Decide the hostname before buying. A subdomain of a domain ATS already owns (for example
   `tree.<their-domain>`) needs no purchase and keeps email sending on a domain that already has
   reputation. If buying new on Spaceship, buy it in ATS's own Spaceship account.
2. Render → service → **Settings → Custom Domains → Add Custom Domain** → the hostname. Render shows
   the record it wants.
3. Spaceship → Domain List → the domain → **Advanced DNS** → add it:
   - subdomain (`tree`): `CNAME`, host `tree`, value `kinfolk-rc34.onrender.com`.
   - root domain: `ALIAS` to `kinfolk-rc34.onrender.com` if offered, else the `A` record Render shows;
     and `www` as a `CNAME`. Delete Spaceship's parking records on the same host first.
   - If DNS is on Cloudflare instead: the record must be *DNS only* (grey cloud) until Render has
     issued the certificate.
4. Render → **Verify**. Both columns go green (Verified, then Certificate) within the hour.
5. `https://<hostname>/api/health` returns `{"status":"ok"}`.

Do **not** change `WEB_URL` yet — step 6.

## 5. Email

**Done on 2026-12-02 with Resend**, sending domain `ats.myloving.family` (verified). Three records
were added at Spaceship, all under `ats`: `TXT resend._domainkey.ats`, `CNAME send.ats` →
`send.forge.rmta.net`, `CNAME rsend.ats` → `rsend.forge.rmta.net`. Resend's optional `_dmarc`
record was left out: it sits on the root domain, which carries the company's Microsoft 365 mail.
Still to do: step 5 below, a real message arriving in an inbox.

**Who:** whoever administers the domain's DNS (step 4) and can create the provider account.
Without this, password reset, access invitations and review links are written to a folder on the
server and never delivered.

1. Pick **Postmark** (recommended) or **Resend**. Create the account under ATS.
2. Add a **sending domain** = the domain from step 4. The provider shows DKIM and Return-Path
   records; add them at Spaceship (or Cloudflare) exactly as given. Wait for the provider to show
   the domain verified.
3. Get SMTP credentials (Postmark: server → *Message Streams* → *Transactional* → SMTP settings;
   Resend: *SMTP* page). The app takes one URL:
   `SMTP_URL=smtp://<username>:<password>@smtp.postmarkapp.com:587` (Resend:
   `smtp://resend:<api key>@smtp.resend.com:587`). If the password has `@`, `:` or `/`, URL-encode it.
4. Render → Environment: `SMTP_URL` as above; `MAIL_FROM=Kinfolk <no-reply@<domain>>` (the address
   must be on the verified domain, and must not be `@localhost`). Save and deploy.
5. Verify: *Forgot password* on the sign-in screen with the demo address; the code arrives in the
   inbox. Then send yourself a tree invitation from a person's card.

## 6. Switch the app to the domain

**Step 1 and 2 done on 2026-12-02**; step 3 is still to come, once nobody uses the onrender URL.

**Who:** anyone with the Render dashboard.

1. Render → Environment: `WEB_URL=https://<hostname>` (no trailing slash). Leave
   `API_URL=https://kinfolk-rc34.onrender.com` for now: the CSRF check accepts both origins, so
   the old URL keeps working while people move over (`apps/api/src/lib/csrf.ts`).
2. Deploy. Sign in at the new hostname (sessions are per hostname; everyone signs in once more).
   Create a share link; it must start with the new hostname.
3. Later, when nobody uses the onrender URL: set `API_URL` to the same `https://<hostname>` and,
   in Settings → Custom Domains, turn off **Render Subdomain** if ATS wants only one address.
   Any share or review links sent while `WEB_URL` was the onrender URL still work until then.

## 7. Production mode

**Steps 1 and 2 done on 2026-12-02:** `ALLOW_DEV_ADAPTERS` is removed and the boot log has no PREVIEW
block. The demo account stays, by the owner's decision.

**Who:** anyone with the Render dashboard. Only after 3 and 5 are verified.

1. Render → Environment → delete `ALLOW_DEV_ADAPTERS`. Deploy.
2. The boot log must **not** print the "running as a PREVIEW deployment" block. If the service fails
   to boot, the log names the missing variable (`env.ts` refuses to start without storage and SMTP in
   production — that is the point).
3. `RECORDS_PASSPHRASE` was removed on 2026-12-02 at the owner's request; nothing to do. Record
   PDFs are open to every member of their tree.
4. Google sign-in stays off by decision (ADR 038); nothing to do.
5. Decide the demo account: either rotate its password (`pnpm db:seed` against the hosted database
   with a new `SEED_PASSWORD`, see DEPLOY.md §4) or delete it from the account page once ATS has
   their own accounts. Sample data must not live beside real client trees.

## 8. Hand-over

1. `docs/DEPLOY.md`: replace "preview" language where it is no longer true, name the hostname, the
   R2 bucket and the email provider, and remove the "sample data only" warning once step 7 is done.
   Commit as `docs(deploy): production on <hostname>`.
2. Give ATS: the URL, the demo or their own login, the records passphrase, and where the Cloudflare,
   email-provider and Spaceship logins are kept.
3. Backups: `docs/BACKUP.md`. The nightly off-site backup needs three GitHub secrets and
   `BACKUP_TOKEN` on Render; run it once by hand and open the artifact with the passphrase.

## Verification checklist (all of it, at the end)

- [x] Nightly off-site backup has run green once (2026-12-03, run 2: dump restored on the runner, 3 users, 2 trees, 16 people; uploads copied; pack encrypted and re-opened)
- [ ] One backup artifact downloaded and decrypted by hand with the passphrase (`docs/BACKUP.md`, "Getting it back")
- [x] GitHub Actions green on `main`; Render set to deploy after checks pass
- [x] `https://ats.myloving.family/api/health` → `{"status":"ok"}`; sign-in works there
- [x] Photo upload survives a redeploy (disk)
- [ ] Forgot-password email arrives; an invitation email arrives
- [x] Boot log shows no PREVIEW block; `ALLOW_DEV_ADAPTERS` absent
- [x] `RECORDS_PASSPHRASE` removed by decision (2026-12-02)
- [ ] Share link and review link open on the new hostname
- [x] `.env.example` guard test committed
