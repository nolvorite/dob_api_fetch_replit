#!/usr/bin/env node

const repository =
  process.env.CLAUDE_AGENT_REPOSITORY ?? "nolvorite/dob_api_fetch_replit";
const token = process.env.GH_BOOTSTRAP_TOKEN ?? process.env.GITHUB_TOKEN;
const workflow = "claude-edit.yml";
const maxPromptLength = 10_000;
const pollIntervalMs = 5_000;
const timeoutMs = 20 * 60 * 1_000;

function usage() {
  process.stdout.write(
    'Usage: node scripts/claude-edit.mjs "Describe the code change"\n' +
      "Or pipe a prompt on stdin. Requires GH_BOOTSTRAP_TOKEN or GITHUB_TOKEN.\n",
  );
}

async function readPrompt() {
  const fromArgs = process.argv.slice(2).join(" ").trim();
  if (fromArgs) return fromArgs;
  if (process.stdin.isTTY) return "";

  let input = "";
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > maxPromptLength) break;
  }
  return input.trim();
}

async function githubRequest(path, init = {}) {
  const response = await fetch(
    `https://api.github.com/repos/${repository}${path}`,
    {
      ...init,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(init.headers ?? {}),
      },
    },
  );

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const message = typeof body.message === "string" ? `: ${body.message}` : "";
    throw new Error(`GitHub API returned ${response.status}${message}`);
  }

  if (response.status === 204) return null;
  return response.json();
}

async function main() {
  const prompt = await readPrompt();
  if (prompt === "--help" || prompt === "-h") {
    usage();
    return;
  }
  if (!token) {
    throw new Error(
      "Set GH_BOOTSTRAP_TOKEN or GITHUB_TOKEN before running this command.",
    );
  }
  if (!prompt) {
    usage();
    throw new Error("A prompt is required.");
  }
  if (prompt.length > maxPromptLength) {
    throw new Error(`Prompts must be ${maxPromptLength} characters or fewer.`);
  }

  const startedAt = Date.now();
  await githubRequest(`/actions/workflows/${workflow}/dispatches`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ref: "main", inputs: { prompt } }),
  });

  process.stdout.write(`Prompt submitted to ${repository}.\n`);
  process.stdout.write(
    `Workflow: https://github.com/${repository}/actions/workflows/${workflow}\n`,
  );

  let runId;
  while (Date.now() - startedAt < timeoutMs) {
    const data = await githubRequest(
      `/actions/workflows/${workflow}/runs?event=workflow_dispatch&branch=main&per_page=10`,
    );
    const run = data.workflow_runs?.find(
      (candidate) => Date.parse(candidate.created_at) >= startedAt - 15_000,
    );
    if (run) {
      runId = run.id;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }

  if (!runId) {
    throw new Error("The GitHub workflow did not start before the timeout.");
  }

  while (Date.now() - startedAt < timeoutMs) {
    const run = await githubRequest(`/actions/runs/${runId}`);
    if (run.status === "completed") {
      process.stdout.write(`Workflow finished: ${run.conclusion}\n`);
      process.stdout.write(`${run.html_url}\n`);
      if (run.conclusion !== "success") process.exitCode = 1;
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }

  throw new Error(
    `Workflow ${runId} is still running; check the Actions page.`,
  );
}

main().catch((error) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : "The workflow failed."}\n`,
  );
  process.exitCode = 1;
});
