# Backups — what is kept, where, and how to get it back

Two layers. Render's own backups are the fast one; the nightly off-site copy is the one that
still exists if the Render account does not (ADR 045).

| | Covers | Kept for | Lives |
|---|---|---|---|
| Render point-in-time recovery | the database | a few days (see the database's **Recovery** page) | Render |
| Render disk snapshots | uploaded photos and record PDFs | about a week, daily | Render |
| **Nightly off-site backup** | both, in one encrypted file | 90 days | GitHub (this repository's Actions artifacts) |

## The nightly backup

`.github/workflows/backup.yml`, every night at 09:17 UTC, and on demand from the Actions page
(**Backup → Run workflow**). Each run:

1. dumps the database with `pg_dump`;
2. restores that dump into a scratch database on the runner and counts the rows — a dump that will
   not restore fails the run;
3. copies every uploaded file through the server's backup routes and checks each size
   (`scripts/backup/fetchUploads.mjs`);
4. packs both, encrypts the pack with `BACKUP_PASSPHRASE` (AES-256), decrypts it again to prove the
   passphrase opens it, and keeps the encrypted file as an artifact named `kinfolk-backup-<time>`.

A failed run emails the repository owner. **Read that email.** The usual causes: a secret was
changed on one side only, the database URL changed (Render rotates it if the database is
recreated), or the site was mid-deploy for longer than the script's retries.

### Secrets

| Where | Name | What |
|---|---|---|
| GitHub → Settings → Secrets and variables → Actions | `BACKUP_DATABASE_URL` | Render → the database → **External Database URL** |
| GitHub, same page | `BACKUP_TOKEN` | 32+ random characters |
| Render → the service → Environment | `BACKUP_TOKEN` | the same value |
| GitHub, same page | `BACKUP_PASSPHRASE` | encrypts every backup |

`BACKUP_PASSPHRASE` must also be written down somewhere that is neither GitHub nor Render (ATS's
secure folder). GitHub will never show it again, and **a backup cannot be opened without it** —
not by GitHub, not by anyone. Changing it only affects backups made afterwards; keep the old one
until the last backup made with it has expired.

`BACKUP_TOKEN` lets its holder download every uploaded file, so treat it like a password. Without
it set on Render the backup routes do not exist at all.

### Things that will go wrong one day

- **GitHub switches the schedule off** after 60 days with no commit to the repository, and emails
  the owner. Actions page → Backup → *Enable workflow*.
- **Storage.** A private repository on the free plan has 500 MB of artifact storage, and 90 nightly
  backups share it. Each run's summary shows the size. When `size × 90` approaches the allowance,
  lower `retention-days` in the workflow, or move the artifacts to a storage bucket.
- **The database moves to a new major version.** Change `POSTGRES_IMAGE` in the workflow to match;
  `pg_dump` refuses a server newer than itself.

## Getting it back

You need: the artifact (Actions → the run → **Artifacts**, downloads as a zip), the passphrase,
`gpg`, and the PostgreSQL client tools of the server's major version.

```bash
unzip kinfolk-backup-*.zip
gpg --decrypt kinfolk-*.tar.gz.gpg > kinfolk.tar.gz      # asks for BACKUP_PASSPHRASE
tar -xzf kinfolk.tar.gz                                   # database.dump, counts.txt, uploads/
```

**The database.** Never restore over the live one. Make a new database on Render, restore into it,
look at it, and only then point the service at it:

```bash
pg_restore --no-owner --no-privileges --exit-on-error -d "<new database's external URL>" database.dump
```

Compare a few counts with `counts.txt` (users | trees | people | migrations), then set the
service's `DATABASE_URL` to the new database's **internal** URL and deploy.

**The uploads.** `uploads/` is the upload folder exactly as it lay on the server's disk
(`/var/data/storage`). To put files back, open the service's **Shell** on Render and copy them
into that folder at the same relative paths; each file travels with its `.meta.json` neighbour.
For one lost photo, that is two files. Restoring a whole disk is quicker from Render's own disk
snapshot (service → **Disks** → *Restore*), if one from before the loss still exists.

**Practice it.** Once after setting this up, and after any change to the workflow, download the
latest artifact and run the three commands above. A backup nobody has opened is not yet a backup.

## Taking a copy by hand

Before anything risky (a migration, a plan change, deleting a service):

```bash
pg_dump --format=custom --no-owner "<external database URL>" -f kinfolk-$(date +%F).dump
SITE_URL=https://ats.myloving.family BACKUP_TOKEN=... node scripts/backup/fetchUploads.mjs uploads-$(date +%F)
```
