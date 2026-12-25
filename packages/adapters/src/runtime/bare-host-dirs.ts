/**
 * Kovalio fork: make a bare runtime's working directories writable by the login
 * before a build stages into them.
 *
 * On a server connected as a non-root user with passwordless sudo, /opt/kovalio
 * usually exists already and is root-owned (the edge install creates it). Only
 * `releases/` was handed to the login, so every bare deploy failed with
 * "mkdir: cannot create directory '/opt/kovalio/.builds/…': Permission denied",
 * and the supervisor's `.artifacts` / `.pids` / `.logs` would have failed next.
 *
 * The base itself is left alone: it also holds root-owned edge state (`static/`).
 * A root login, or a base the login already owns, costs one probe.
 *
 * See FORK_PATCHES.md.
 */
import type { CommandExecutor } from "../types";
import { reportCaughtError as observeCaughtError } from "@repo/core/diagnostics";
import { ensureOwnedDir } from "../system/elevated-executor";
import { sq } from "../system/local-shell";

export const BARE_HOST_DIRS = [".builds", ".artifacts", ".pids", ".logs", "shared"] as const;

export async function ensureBareHostDirs(
  executor: CommandExecutor,
  workDir: string,
): Promise<void> {
  try {
    await executor.exec(`mkdir -p ${sq(workDir)} && [ -w ${sq(workDir)} ]`);
    return;
  } catch (diagnosticFailure) {
    observeCaughtError(diagnosticFailure, "adapters/runtime/bare-host-dirs");
  }
  for (const dir of BARE_HOST_DIRS) await ensureOwnedDir(executor, `${workDir}/${dir}`);
}
