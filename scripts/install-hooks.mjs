// Points Git at the repo's .githooks folder, so everyone gets the same hooks. npm runs this on
// `npm install` (the "prepare" script). Written in Node rather than shell so it works on Windows too.
import { execSync } from "node:child_process";

try {
  // Not a Git checkout (a downloaded copy, say): nothing to set up.
  execSync("git rev-parse --git-dir", { stdio: "ignore" });
} catch {
  process.exit(0);
}

try {
  execSync("git config core.hooksPath .githooks", { stdio: "ignore" });
} catch (err) {
  // Never fail `npm install` over hooks.
  console.warn("Couldn't set up the Git hooks:", err instanceof Error ? err.message : err);
}
