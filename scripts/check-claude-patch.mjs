import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";

const allowedPaths = [
  "artifacts/api-server/src/",
  "lib/api-spec/openapi.yaml",
  "lib/db/src/",
  "scripts/src/",
];

function assertAllowed(filePath) {
  if (
    filePath.startsWith("/") ||
    filePath.split("/").includes("..") ||
    !allowedPaths.some((prefix) =>
      prefix.endsWith("/") ? filePath.startsWith(prefix) : filePath === prefix,
    )
  ) {
    throw new Error(`The patch changes a protected path: ${filePath}`);
  }
}

async function main() {
  const patchPath = process.argv[2];
  if (!patchPath) throw new Error("Provide a patch file.");

  const patch = await readFile(patchPath, "utf8");
  if (!patch.startsWith("diff --git ")) {
    throw new Error("The patch must start with a standard git diff header.");
  }

  const sections = patch.split(/(?=^diff --git )/m);
  for (const section of sections) {
    const [header, ...lines] = section.split("\n");
    const match = /^diff --git a\/([^\s]+) b\/([^\s]+)$/.exec(header);
    if (!match) {
      throw new Error("The patch contains an unsupported diff header.");
    }

    const [oldPath, newPath] = match.slice(1);
    assertAllowed(oldPath);
    assertAllowed(newPath);
    if (
      lines.some(
        (line) =>
          line === "GIT binary patch" ||
          line.startsWith("new file mode 120000") ||
          line.startsWith("old mode 120000") ||
          line.startsWith("new mode 120000"),
      )
    ) {
      throw new Error("Binary files and symbolic links are not allowed.");
    }

    for (const line of lines) {
      if (/^(?:rename|copy) (?:from|to) /.test(line)) {
        throw new Error("Renamed or copied files are not allowed in a patch.");
      }
      const marker = /^(---|\+\+\+) (.+)$/.exec(line);
      if (!marker || marker[2] === "/dev/null") continue;

      const expectedPrefix = marker[1] === "---" ? "a/" : "b/";
      if (!marker[2].startsWith(expectedPrefix)) {
        throw new Error("The patch contains an unsupported file marker.");
      }
      const markedPath = marker[2].slice(expectedPrefix.length);
      assertAllowed(markedPath);
      if (markedPath !== (marker[1] === "---" ? oldPath : newPath)) {
        throw new Error("Patch headers do not agree about the changed path.");
      }
    }
  }

  execFileSync("git", ["apply", "--check", patchPath], { stdio: "inherit" });
  execFileSync("git", ["apply", patchPath], { stdio: "inherit" });
}

main().catch((error) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : "Patch validation failed."}\n`,
  );
  process.exitCode = 1;
});
