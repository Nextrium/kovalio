/**
 * Kovalio fork: a PID ceiling on every app container.
 *
 * Docker sets none by default, so a fork bomb (or a runaway worker pool) in one
 * app exhausts the host's process table and takes down the edge, the control
 * plane and every other app on the box. The default leaves room for thread-heavy
 * runtimes (JVM, Chromium). KOVALIO_CONTAINER_PIDS_LIMIT changes it; 0 removes it.
 *
 * See FORK_PATCHES.md.
 */
export const DEFAULT_CONTAINER_PIDS_LIMIT = 4096;

export function containerPidsLimit(
  raw: string | undefined = process.env.KOVALIO_CONTAINER_PIDS_LIMIT,
): { PidsLimit?: number } {
  const value = raw?.trim();
  if (!value) return { PidsLimit: DEFAULT_CONTAINER_PIDS_LIMIT };
  const limit = Number(value);
  // A typo must not silently remove the ceiling.
  if (!Number.isInteger(limit) || limit < 0) return { PidsLimit: DEFAULT_CONTAINER_PIDS_LIMIT };
  return limit === 0 ? {} : { PidsLimit: limit };
}
