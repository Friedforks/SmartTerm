const { chmodSync, existsSync } = require("node:fs");
const { join } = require("node:path");

const roots = [
  join(__dirname, "..", "node_modules", "node-pty", "prebuilds", "darwin-arm64", "spawn-helper"),
  join(__dirname, "..", "node_modules", "node-pty", "prebuilds", "darwin-x64", "spawn-helper"),
  join(__dirname, "..", "node_modules", "node-pty", "prebuilds", "linux-arm64", "spawn-helper"),
  join(__dirname, "..", "node_modules", "node-pty", "prebuilds", "linux-x64", "spawn-helper"),
];

for (const helperPath of roots) {
  if (existsSync(helperPath)) {
    chmodSync(helperPath, 0o755);
  }
}

