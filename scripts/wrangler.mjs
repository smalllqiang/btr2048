import { spawn } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const WRANGLER_BIN = join(
  ROOT,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "wrangler.cmd" : "wrangler",
);

const child = spawn(WRANGLER_BIN, process.argv.slice(2), {
  cwd: ROOT,
  env: {
    ...process.env,
    // Wrangler tries to write its config and logs under ~/.config. Keep those
    // inside the repo so the command also works in sandboxed environments.
    XDG_CONFIG_HOME: join(ROOT, ".wrangler-home"),
  },
  stdio: "inherit",
});

child.on("error", (error) => {
  console.error(`Unable to start Wrangler: ${error.message}`);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
