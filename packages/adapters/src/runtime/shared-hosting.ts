/**
 * Kovalio fork: shared-hosting policy.
 *
 * Upstream trusts everyone who can write to a project with the machine it runs on:
 * a project may bind-mount any host path, join any container's namespaces, run as a
 * root host process, or build from a control-plane folder. That is reasonable for an
 * operator's own apps and unsafe when projects belong to customers.
 *
 * KOVALIO_SHARED_HOSTING=true closes those doors. The checks sit in the runtime,
 * right before the daemon or the host is touched, so they hold however a value got
 * into a project (API, CLI, compose file, git push, import). Projects listed in
 * KOVALIO_TRUSTED_PROJECTS (comma-separated ids) keep the upstream behaviour.
 *
 * See FORK_PATCHES.md.
 */
import { posix } from "node:path";
import type Dockerode from "dockerode";
import { AppError, parseVolumeMount } from "@repo/core";

type Env = Record<string, string | undefined>;

const PROJECT_LABEL = "kovalio.project";
/** What Docker accepts as a volume NAME. Anything else is treated as a host path. */
const VOLUME_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

export function sharedHostingEnabled(env: Env = process.env): boolean {
  return /^(1|true|yes|on)$/i.test(env.KOVALIO_SHARED_HOSTING?.trim() ?? "");
}

/** Whether the shared-hosting limits apply to this project. */
export function isRestrictedProject(projectId: string, env: Env = process.env): boolean {
  if (!sharedHostingEnabled(env)) return false;
  const trusted = (env.KOVALIO_TRUSTED_PROJECTS ?? "").split(",").map((id) => id.trim());
  return !trusted.includes(projectId);
}

export function sharedHostingError(what: string): AppError {
  return new AppError(
    `${what} is not available on this shared server. Ask the server's administrator if this project needs it.`,
    403,
    "SHARED_HOSTING_RESTRICTED",
  );
}

/** Bare host processes and builds on the control plane run outside any container. */
export function assertHostProcessAllowed(projectId: string): void {
  if (isRestrictedProject(projectId)) throw sharedHostingError("Running directly on the host");
}

/** A folder path on the control plane, as opposed to an uploaded or cloned source. */
export function assertServerFolderAllowed(projectId: string): void {
  if (isRestrictedProject(projectId))
    throw sharedHostingError("Deploying from a folder on the server");
}

/**
 * Config files Kovalio generates for a service (app templates) are bind-mounted from the
 * host. Only this project's own folder, and only read-only.
 */
function isOwnGeneratedConfig(projectId: string, spec: string, source: string): boolean {
  const root = `${process.env.KOVALIO_APP_CONFIG_DIR || "/var/lib/kovalio/app-config"}/${projectId}/`;
  return (
    /^[A-Za-z0-9_-]+$/.test(projectId) &&
    source.startsWith(root) &&
    posix.normalize(source) === source &&
    /:ro$/.test(spec)
  );
}

/** No host paths, and no volume another project's container already mounts. */
export async function assertBindsAllowed(
  docker: Pick<Dockerode, "listContainers">,
  projectId: string,
  binds: readonly string[],
): Promise<void> {
  if (!isRestrictedProject(projectId)) return;
  const names = new Set<string>();
  for (const spec of binds) {
    const { source } = parseVolumeMount(spec);
    if (!source) continue; // anonymous volume
    if (isOwnGeneratedConfig(projectId, spec, source)) continue;
    if (!VOLUME_NAME.test(source)) throw sharedHostingError(`Mounting the host path "${source}"`);
    names.add(source);
  }
  if (names.size === 0) return;
  // Fails closed: an unanswered daemon must not hand over somebody's volume.
  for (const container of await docker.listContainers({ all: true })) {
    if (container.Labels?.[PROJECT_LABEL] === projectId) continue;
    const taken = container.Mounts?.find((mount) => mount.Name && names.has(mount.Name));
    if (taken) throw sharedHostingError(`Volume "${taken.Name}" belongs to another project and`);
  }
}

/** `container:<ref>` may only name a container of the same project. */
export async function assertNamespacesAllowed(
  docker: Pick<Dockerode, "getContainer">,
  projectId: string,
  namespaces: { network?: string; pid?: string } | undefined,
): Promise<void> {
  if (!isRestrictedProject(projectId)) return;
  for (const value of [namespaces?.network, namespaces?.pid]) {
    if (!value || value === "none") continue;
    const ref = value.startsWith("container:") ? value.slice("container:".length) : "";
    const owner = ref
      ? (await docker.getContainer(ref).inspect()).Config?.Labels?.[PROJECT_LABEL]
      : undefined;
    if (owner !== projectId)
      throw sharedHostingError("Sharing another container's network or processes");
  }
}

/** Ports stay on loopback, behind the edge. */
export function assertPortsAllowed(
  projectId: string,
  bindings: Record<string, ReadonlyArray<{ HostIp?: string }>>,
): void {
  if (!isRestrictedProject(projectId)) return;
  for (const binding of Object.values(bindings).flat()) {
    if (binding.HostIp !== "127.0.0.1" && binding.HostIp !== "::1")
      throw sharedHostingError("Publishing a port on a public interface");
  }
}

/** A name collision must not stop and delete someone else's container. */
export function assertReplaceAllowed(
  projectId: string,
  existing: { Name?: string; Config?: { Labels?: Record<string, string> } },
): void {
  if (!isRestrictedProject(projectId)) return;
  if (existing.Config?.Labels?.[PROJECT_LABEL] !== projectId) {
    const name = existing.Name?.replace(/^\//, "") ?? "with this name";
    throw sharedHostingError(`Replacing the container ${name}, which belongs to another project,`);
  }
}
