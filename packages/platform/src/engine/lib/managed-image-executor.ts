/**
 * Kovalio fork: the executor a managed-image build (edge, mail) runs through.
 *
 * `deliverManagedImage` runs `docker build` on the target, and the reconcilers
 * handed it the raw login executor. On a server connected as a non-root user with
 * passwordless sudo — a setup the installers support — that user is outside the
 * `docker` group, so the build failed with "permission denied ... docker.sock"
 * before `ensureContainerEdge` (which does elevate) ever ran. Elevate the same way
 * the installers do; a host with no route to root keeps the original executor and
 * fails exactly as before.
 *
 * See FORK_PATCHES.md.
 */
import { reportCaughtError as observeCaughtError } from "@repo/core/diagnostics";
import { privilegedExecutor, type CommandExecutor } from "@repo/adapters";

export async function managedImageBuildExecutor(
  executor: CommandExecutor,
): Promise<CommandExecutor> {
  // A failed privilege probe must not fail a delivery that worked before this
  // patch (a root login needs no elevation), so it falls back to the login.
  try {
    const grant = await privilegedExecutor(executor, "Building the managed image", {
      onRefusedHost: "proceed",
    });
    return grant.supported ? grant.value.executor : executor;
  } catch (diagnosticFailure) {
    observeCaughtError(diagnosticFailure, "platform/engine/lib/managed-image-executor");
    return executor;
  }
}
