import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const model = "claude-sonnet-5-5";
const maxTokens = 8192;
const maxContextCharacters = 220_000;
const allowedPaths = [
  "artifacts/api-server/src/",
  "lib/api-spec/openapi.yaml",
  "lib/db/src/",
  "scripts/src/",
];

function isAllowed(filePath) {
  return allowedPaths.some((prefix) =>
    prefix.endsWith("/") ? filePath.startsWith(prefix) : filePath === prefix,
  );
}

async function main() {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  const prompt = process.env.CLAUDE_PROMPT?.trim();
  const outputPath = process.argv[2];
  if (!apiKey)
    throw new Error(
      "ANTHROPIC_API_KEY is not configured in GitHub Actions secrets.",
    );
  if (!prompt) throw new Error("The workflow did not receive a prompt.");
  if (!outputPath) throw new Error("Provide the patch output path.");

  const trackedPaths = execFileSync(
    "git",
    ["ls-files", "--", ...allowedPaths],
    { encoding: "utf8" },
  )
    .split("\n")
    .filter((filePath) => filePath && isAllowed(filePath));

  let context = "";
  for (const filePath of trackedPaths) {
    const contents = await readFile(filePath, "utf8");
    const next = `\n\n--- FILE: ${filePath} ---\n${contents}`;
    if (context.length + next.length > maxContextCharacters) {
      throw new Error(
        "The allowed source context is too large for one Claude request.",
      );
    }
    context += next;
  }

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      system:
        "You are making a code change in a public TypeScript pnpm workspace. " +
        "Return only a unified git diff with standard diff --git headers. " +
        "Change only these paths: artifacts/api-server/src/**, " +
        "lib/api-spec/openapi.yaml, lib/db/src/**, and scripts/src/**. " +
        "Do not change dependencies, workflows, deployment configuration, " +
        "secrets, or generated files. Do not include explanatory prose or " +
        "code fences. If the request cannot be completed safely within those " +
        "paths, return no diff.",
      messages: [
        {
          role: "user",
          content: `Requested change:\n${prompt}\n\nRepository source context:${context}`,
        },
      ],
    }),
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof result.error?.message === "string"
        ? `: ${result.error.message}`
        : "";
    throw new Error(
      `Claude API request failed with HTTP ${response.status}${message}`,
    );
  }

  const text = (result.content ?? [])
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();
  const patch = text
    .replace(/^```(?:diff|patch)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  if (!patch.startsWith("diff --git ")) {
    throw new Error(
      "Claude did not return a unified git patch for the requested change.",
    );
  }

  await writeFile(path.resolve(outputPath), `${patch}\n`, { mode: 0o600 });
}

main().catch((error) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : "Patch generation failed."}\n`,
  );
  process.exitCode = 1;
});
