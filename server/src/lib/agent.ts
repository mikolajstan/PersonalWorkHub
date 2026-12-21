import { spawn } from "node:child_process";
import os from "node:os";
import { HttpError } from "../http/errors";

// Runs the claude command once, for a single request with no tools: "write a summary of this".
// This is not the terminal (src/terminal): nothing is typed into a shell and nobody can steer it.
// The prompt goes in on stdin, the answer comes back on stdout, and the process ends.

/** Sends a prompt to the agent and gives back its answer. */
export type RunAgent = (prompt: string) => Promise<string>;

export interface AgentConfig {
  /** The claude command: SUMMARY_COMMAND, or claude. */
  command: string;
  /** The model it runs: SUMMARY_MODEL, or haiku. */
  model: string;
}

/** How long it may take before it's stopped. */
const TIMEOUT_MS = 3 * 60_000;
/** More than this much output is cut: a summary is never that long. */
const MAX_OUTPUT_CHARS = 200_000;

/** What the user sees of a failure: the end of what the process printed, on one line. */
const tail = (text: string, limit = 300) => text.replace(/\s+/g, " ").trim().slice(0, limit);

/**
 * The runner for a claude command. Only one request runs at a time, so clicking twice (or two
 * browsers) doesn't start two agents.
 *
 * It runs in the temporary folder, so it doesn't read the repository's CLAUDE.md, with every tool
 * turned off and without saving the session as a chat.
 */
export function claudeRunner(config: AgentConfig, timeoutMs = TIMEOUT_MS): RunAgent {
  let busy = false;
  return async (prompt) => {
    if (busy) {
      throw new HttpError(
        409,
        "summary_running",
        "A summary is already being written. Wait for it to finish.",
      );
    }
    busy = true;
    try {
      return await run(config, prompt, timeoutMs);
    } finally {
      busy = false;
    }
  };
}

function run({ command, model }: AgentConfig, prompt: string, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    // On Windows claude is a .cmd file, which only a shell starts. The shell needs an empty
    // argument written out, and a path with spaces quoted.
    const windows = process.platform === "win32";
    const program = windows && /\s/.test(command) ? `"${command}"` : command;
    const args = [
      "-p",
      "--model",
      model,
      "--tools",
      windows ? '""' : "",
      "--no-session-persistence",
    ];
    const child = spawn(program, args, {
      cwd: os.tmpdir(),
      shell: windows,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });

    let output = "";
    let errors = "";
    let finished = false;
    const finish = (settle: () => void) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      settle();
    };
    const timer = setTimeout(() => {
      child.kill();
      finish(() =>
        reject(
          new HttpError(
            504,
            "summary_timeout",
            `The agent took longer than ${Math.round(timeoutMs / 1000)} seconds and was stopped.`,
          ),
        ),
      );
    }, timeoutMs);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      if (output.length < MAX_OUTPUT_CHARS) output += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      if (errors.length < 4_000) errors += chunk;
    });
    child.on("error", (error: NodeJS.ErrnoException) => {
      finish(() =>
        reject(
          error.code === "ENOENT"
            ? new HttpError(
                503,
                "agent_not_found",
                `The command "${command}" was not found. Install Claude Code, or set SUMMARY_COMMAND in .env to where it is.`,
              )
            : new HttpError(
                502,
                "agent_failed",
                `The agent could not be started: ${error.message}`,
              ),
        ),
      );
    });
    child.on("close", (code) => {
      finish(() => {
        if (code === 0) return resolve(output);
        // Some problems (not logged in, a wrong model) are printed on stdout, not stderr.
        const why = tail(errors) || tail(output) || `exit code ${code}`;
        reject(new HttpError(502, "agent_failed", `The agent stopped with an error: ${why}`));
      });
    });
    // If the process ends before it has read everything, writing to it fails; "close" tells why.
    child.stdin.on("error", () => {});
    child.stdin.end(prompt);
  });
}
