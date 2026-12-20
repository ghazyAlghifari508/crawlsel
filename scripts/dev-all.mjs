import { spawn } from "node:child_process";

// Development helper: runs the web server and the extraction worker together
// with shared output and one signal that stops both. No process manager needed.
const children = [
  spawn("bun", ["run", "dev"], { stdio: "inherit", shell: process.platform === "win32" }),
  spawn("bun", ["run", "dev:worker"], { stdio: "inherit", shell: process.platform === "win32" }),
];

let stopping = false;
const stop = (signal) => {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode === null && !child.killed) child.kill(signal);
  }
};

process.once("SIGINT", () => stop("SIGINT"));
process.once("SIGTERM", () => stop("SIGTERM"));

let remaining = children.length;
let exitCode = 0;
for (const child of children) {
  child.on("exit", (code, signal) => {
    remaining -= 1;
    if (!stopping && (code !== 0 || signal)) {
      exitCode = code ?? 1;
      stop("SIGTERM");
    }
    if (remaining === 0) process.exit(exitCode);
  });
}
