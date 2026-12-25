/**
 * Kovalio fork: strict edge inventory for the raw Docker Compose install.
 * See FORK_PATCHES.md.
 *
 * The compose api container drives the daemon over the mounted socket and ships
 * no Docker CLI, and with no host channel (KOVALIO_HOST_SSH_HOST unset) its
 * "This Server" executor refuses every command. `scanKovalioEdgeStrict` proves
 * the edge through `docker ps` / `docker exec`, so port allocation failed every
 * deploy with "neither Docker nor bare OpenResty inventory is available" while
 * the edge was serving traffic. This answers the same questions over the socket.
 *
 * Kept strict: an edge we cannot inspect, a missing or stopped container, and an
 * empty config dump all throw. Nothing here ever reads as an empty edge.
 */

import type Dockerode from "dockerode";

import { reportCaughtError as observeCaughtError } from "@repo/core/diagnostics";
import type { CommandExecutor } from "../../../types";
import { isHostChannelUnavailableError, isRuntimeNotFoundError } from "../../errors";
import { LocalExecutor } from "../../local-executor";
import { EDGE_CONTAINER_NAME, isOurEdgeContainer } from "../../port-owner";

const DOCKER_SOCKET = "/var/run/docker.sock";

/**
 * Whether `executor` is THIS compose api's own box: the local executor, or the
 * handle `unavailableExecutor` substitutes when the host channel is missing.
 * SSH executors (remote servers, or a working host channel) never qualify, so
 * their edge is still proven through their own Docker CLI.
 */
async function isComposeLocal(executor: CommandExecutor): Promise<boolean> {
  if (executor instanceof LocalExecutor) return true;
  try {
    await executor.exec("true");
    return false;
  } catch (err) {
    if (isHostChannelUnavailableError(err)) return true;
    // Any other failure: not provably this box, so the caller keeps its CLI-based path.
    observeCaughtError(err, "adapters/system/proxy/import/compose-edge-inventory");
    return false;
  }
}

/**
 * The compose edge's resolved config (`openresty -T`), read over the Docker
 * socket. Null when this is not the local compose docker-edge topology, so the
 * caller keeps its CLI-based path. Throws whenever the edge can't be proven.
 */
export async function composeEdgeConfigDump(
  executor: CommandExecutor,
  knownContainer?: string | null,
): Promise<string | null> {
  if (process.env.KOVALIO_EDGE_MODE !== "docker") return null;
  if (!(await isComposeLocal(executor))) return null;

  const name =
    knownContainer?.trim() || process.env.KOVALIO_EDGE_CONTAINER?.trim() || EDGE_CONTAINER_NAME;
  const { default: Docker } = await import("dockerode");
  const docker: Dockerode = new Docker({ socketPath: DOCKER_SOCKET });

  let info: Dockerode.ContainerInspectInfo;
  try {
    info = await docker.getContainer(name).inspect();
  } catch (err) {
    if (isRuntimeNotFoundError(err)) {
      throw new Error(
        `Cannot read Kovalio edge routes: no running Kovalio edge container (${name}) is available`,
      );
    }
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Cannot read Kovalio edge routes: Docker socket inspect failed: ${message}`);
  }

  // Same identity rule as `detectEdgeContainer`: the default name, or our image.
  const image = info.Config?.Image ?? "";
  if (name !== EDGE_CONTAINER_NAME && !isOurEdgeContainer(name, image)) {
    throw new Error(`Cannot read Kovalio edge routes: ${name} is not a Kovalio edge container`);
  }
  if (!info.State?.Running) {
    throw new Error("Cannot read Kovalio edge routes: the edge container is not running");
  }

  const { DockerEdgeExecutor } = await import("../../docker-edge-executor");
  const edge = new DockerEdgeExecutor({ containerName: name, docker });
  const dump = await edge.exec("openresty -T 2>/dev/null");
  if (!dump.trim() || !/server\s*\{/.test(dump)) {
    throw new Error("Cannot read Kovalio edge routes: active OpenResty config dump was empty");
  }
  return dump;
}
