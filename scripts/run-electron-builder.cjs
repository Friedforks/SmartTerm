#!/usr/bin/env node

const { spawn } = require("node:child_process");
const path = require("node:path");

const builderCli = path.join(
  __dirname,
  "..",
  "node_modules",
  "electron-builder",
  "out",
  "cli",
  "cli.js",
);

const args = process.argv.slice(2);
const env = {
  ...process.env,
  NODE_OPTIONS: [process.env.NODE_OPTIONS, "--no-deprecation"].filter(Boolean).join(" "),
};

const hiddenLinePatterns = [
  /\[DEP0190\] DeprecationWarning/,
  /duplicate dependency references/,
  /skipped macOS code signing\s+reason=identity explicitly is set to null/,
  /arm64 requires signing, but identity is set to null and signing is being skipped/,
];

function pipeFiltered(stream, target) {
  let pending = "";
  stream.on("data", (chunk) => {
    pending += chunk.toString();
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() || "";
    for (const line of lines) {
      if (!hiddenLinePatterns.some((pattern) => pattern.test(line))) {
        target.write(`${line}\n`);
      }
    }
  });
  stream.on("end", () => {
    if (pending && !hiddenLinePatterns.some((pattern) => pattern.test(pending))) {
      target.write(pending);
    }
  });
}

const child = spawn(process.execPath, [builderCli, ...args], {
  cwd: path.join(__dirname, ".."),
  env,
  stdio: ["inherit", "pipe", "pipe"],
});

pipeFiltered(child.stdout, process.stdout);
pipeFiltered(child.stderr, process.stderr);

child.on("close", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});

child.on("error", (error) => {
  console.error(error);
  process.exit(1);
});
