# ZeronixOS

Business software for small trading and service companies: customers, quotes, orders, invoices, purchases, stock, projects and
double-entry accounts. One install serves many companies, each seeing only its own data. Live at demo.zeronixos.online.

This product is developed only on the `saas` branch. It is separate from Zeronix's internal portal (`main`, `dev`): nothing is
merged from those branches, and the two never share a database.

## Run it on your computer

```
docker compose up -d          # development database on port 5440
cp .env.example .env          # then follow the notes at the top of that file
npm install
npm run dev                   # http://localhost:3100
```

Make yourself a platform admin with `npm run platform-admin -- add --email you@example.com --name "Your Name"`, sign in at
`/platform`, and create a company there. Its first admin joins by the invitation link.

## Checks

| Command | What it checks |
|---|---|
| `npm run typecheck` | types (run `npx next typegen` first on a fresh checkout) |
| `npm run lint` | code rules |
| `npm run check:colors` | screens use design tokens, not fixed colours |
| `npm test` | all tests, on their own database `zeronix_saas_test` |

## How it is built

- **Companies** are rows of `organizations`. Every other table has `organization_id`, filled in by the database.
  Row-level security shows each request only its own company's rows, and every link between tables includes the company number
  (`src/db/harden.ts`), so the database refuses a record that points at another company.
- **Database roles** (`src/db/roles.ts`): the owner runs migrations, `zx_app` is the app, `zx_platform` is the platform console.
- **Database guard** (`src/db/guard.ts`): a ZeronixOS database carries a mark. The app and every script stop if it is missing, so
  a wrong `DATABASE_URL` cannot change another system.
- **Structure**: `src/db/schema.ts`. After a change run `npm run db:generate`, then `npm run db:migrate`.
- **Books** (`src/lib/ledger`): every document posts a balanced entry. Posted entries are never changed, only reversed.
- **Apps** are listed in `src/lib/apps.ts`, their menus in `src/lib/app-nav.ts`, their settings in `src/lib/settings/registry.ts`.
- **Screens** follow [UI-GUIDELINES.md](UI-GUIDELINES.md).

Server, deploys, backups and billing: [production/SAAS.md](production/SAAS.md).
