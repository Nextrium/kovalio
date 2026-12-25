/**
 * Kovalio fork: a memory and CPU ceiling per customer container.
 *
 * Self-hosted projects have no cap unless someone sets one, so on a shared server one
 * leaking app can take every other customer down with it. With shared hosting on, a
 * container gets at most half the machine's memory and all but one of its CPUs. A
 * project's own lower limits still apply. The operator changes the ceiling with
 * KOVALIO_MAX_CONTAINER_MEMORY_MB and KOVALIO_MAX_CONTAINER_CPUS (0 removes it).
 *
 * See FORK_PATCHES.md.
 */
import type Dockerode from "dockerode";
import type { ResourceConfig } from "../types";
import { isRestrictedProject } from "./shared-hosting";

type Env = Record<string, string | undefined>;

/** undefined = not set or a typo (use the default); 0 = the operator removed the ceiling. */
function configured(raw: string | undefined): number | undefined {
  if (!raw?.trim()) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** 0 means "no limit" on both sides, as everywhere else in resource config. */
const lower = (wanted: number | undefined, ceiling: number) =>
  ceiling === 0 ? wanted : wanted && wanted > 0 ? Math.min(wanted, ceiling) : ceiling;

export async function withSharedHostingCeiling<
  T extends Partial<ResourceConfig> | null | undefined,
>(
  docker: Pick<Dockerode, "info">,
  projectId: string,
  resources: T,
  env: Env = process.env,
): Promise<T | Partial<ResourceConfig>> {
  if (!isRestrictedProject(projectId, env)) return resources;
  let memoryMb = configured(env.KOVALIO_MAX_CONTAINER_MEMORY_MB);
  let cpuCores = configured(env.KOVALIO_MAX_CONTAINER_CPUS);
  if (memoryMb === undefined || cpuCores === undefined) {
    // The target daemon's machine, which is not always the one this code runs on.
    const machine = (await docker.info()) as { MemTotal?: number; NCPU?: number };
    memoryMb ??= Math.floor((machine.MemTotal ?? 0) / 2 / 1024 / 1024);
    cpuCores ??= machine.NCPU ? Math.max(1, machine.NCPU - 1) : 0;
  }
  return {
    ...resources,
    memoryMb: lower(resources?.memoryMb, memoryMb),
    cpuCores: lower(resources?.cpuCores, cpuCores),
  };
}
