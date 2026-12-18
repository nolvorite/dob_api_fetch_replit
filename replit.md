# LL97 Public API

An Express API that exposes LL97 entry listing, spreadsheet import, and payment-object update routes.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `node scripts/claude-edit.mjs "Describe a code change"` — request a validated Claude change through GitHub Actions
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (ESM bundle)

## Where things live

- `artifacts/api-server/src/routes/` — Express API routes
- `lib/api-spec/openapi.yaml` — API contract source
- `lib/db/src/schema/` — Drizzle database schema
- `render.yaml` — Render service configuration
- `scripts/` and `.github/workflows/` — CLI prompt dispatch and automated code-update workflow

## Architecture decisions

- Public routes are intentionally unauthenticated, including the import and update operations.
- Claude changes are limited to application source and pass validation before a commit reaches `main`.
- Render deploys from `main`; configure a reachable PostgreSQL `DATABASE_URL` in Render.

## Product

The API provides public LL97 entry reads, spreadsheet imports, and payment-object updates.

## User preferences

Prompts should not contain secrets or private data because the source repository is public.

## Gotchas

- The Render service needs a PostgreSQL database and schema setup before the API can serve database routes.
- Configure `ANTHROPIC_API_KEY` as a GitHub Actions secret before dispatching Claude prompts.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
