# LogiTrak

Tracks exhibitor shipments for Ortiz&Co. shows. Live at https://logitrak.ortizandco.com

`main` is the live site on Vercel. Every other branch gets its own test version.

## Set up

1. **Database.** In the Vercel project, add Neon (Postgres) and connect it. That fills in `DATABASE_URL`. The tables are created on first use.
2. **Attachments.** Add a private Vercel Blob store and connect it.
3. **Sign-in.** In Microsoft Entra, register an app for this organization only, with the Web redirect address `https://<site>/api/auth/callback`, then create a client secret.
4. **Settings.** In Vercel, under Environment Variables, add:

| Name | Value |
| --- | --- |
| `ENTRA_TENANT_ID` | Directory (tenant) ID |
| `ENTRA_CLIENT_ID` | Application (client) ID |
| `ENTRA_CLIENT_SECRET` | The secret's Value. Mark it Sensitive |
| `ADMIN_EMAILS` | Microsoft sign-in addresses of people who are always admins, separated by commas |

Changing the client secret signs everyone out. Microsoft secrets expire, so note the date.

## Who can do what

- Only people added on the Users page (or listed in `ADMIN_EMAILS`) can get in.
- Admins see every shipment and manage users. Everyone else sees the shipments they created.
- The show list is shared.

These rules are checked on the server for every request, in `src/lib/*.functions.ts` and `src/routes/api`.

## Where things are

| Path | What it is |
| --- | --- |
| `src/routes/_authenticated` | The screens |
| `src/routes/api/auth/$step.ts` | Microsoft sign-in |
| `src/routes/api/files.$.ts` | Attachments |
| `src/lib/*.functions.ts` | Reading and saving data |
| `src/lib/db.server.ts` | Database connection and tables |

Run `npm install`, then `npm run dev`. Never commit data files or an `.env` file.
