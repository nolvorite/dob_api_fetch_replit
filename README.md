# LL97 Public API

An Express API for LL97 entry listing, spreadsheet import, and payment-object
updates. The routes are intentionally public and do not require authentication.

See [`lib/api-spec/openapi.yaml`](lib/api-spec/openapi.yaml) for the API
contract and [`CLAUDE_AUTO_DEPLOY.md`](CLAUDE_AUTO_DEPLOY.md) for command-line
Claude updates and Render setup.

## Development

- `pnpm --filter @workspace/api-server run dev` starts the API server.
- `pnpm run typecheck` checks the workspace.
- `pnpm --filter @workspace/api-server run build` builds the production server.
