# Claude code updates and Render deployment

This repository can accept a prompt from the command line, ask Claude to prepare
a patch, validate it, and push it to `main` only when the checks pass. Render
then deploys commits from `main`.

## One-time setup

1. Add `ANTHROPIC_API_KEY` as a GitHub Actions secret in this repository.
   The key is used only by the patch-generation job.
2. Create a Render Blueprint from this repository and choose a service plan.
   The `render.yaml` service uses the `main` branch and deploys on each commit.
3. Set `DATABASE_URL` in the Render service to a PostgreSQL database reachable
   from Render. The Replit database URL is not copied automatically.
4. Add a GitHub fine-grained token as the Replit secret `GH_BOOTSTRAP_TOKEN`.
   Limit it to this repository and grant Actions: Read and write so the command
   can dispatch the workflow and read its status. The one-time repository
   bootstrap also needs Contents and Workflows: Read and write.

## Send a prompt

From the project root in Replit's Shell:

```sh
node scripts/claude-edit.mjs "Add a new read-only endpoint for the current entries"
```

You can also pipe a longer request:

```sh
cat change-request.txt | node scripts/claude-edit.mjs
```

The command waits for the GitHub Actions workflow and reports whether it
succeeded. The workflow updates `main` only after patch validation, workspace
typechecking, and an API server build pass.

## Scope and privacy

Claude can change application source, the OpenAPI contract, database schema
source, and scripts under `scripts/src/`. It cannot change workflow files,
deployment configuration, dependency manifests, or secrets. The patch is
validated in a separate job that does not receive the Claude key; the final
commit job does not execute generated code.

The repository is public. Treat prompts, generated changes, and workflow output
as public. Do not include credentials, personal data, or other private material
in a prompt.
