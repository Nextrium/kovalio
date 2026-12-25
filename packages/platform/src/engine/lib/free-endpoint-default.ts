/**
 * Kovalio fork: may a deploy default a FREE subdomain for a project with no route?
 *
 * `requestBuildAccess` defaults `<slug>.<free domain>` when the caller sends no
 * endpoints (every CLI/SDK folder deploy does). A free subdomain only resolves
 * behind the Kovalio Cloud edge, so on a self-hosted instance that isn't
 * connected to Cloud the default trips `assertFreeEndpointsAllowed` and the whole
 * deploy fails with a Cloud-required error — even when the user has no intention
 * of using a free domain. Default it only where it can work; elsewhere the deploy
 * proceeds without a public route, and a domain can be added afterwards.
 *
 * See FORK_PATCHES.md.
 */
import { reportCaughtError as observeCaughtError } from "@repo/core/diagnostics";
import { isCloudConnectedForOrg } from "./cloud/session";
import { platform } from "./platform-config";

export async function canDefaultFreeEndpoint(organizationId: string): Promise<boolean> {
  try {
    if (platform().target === "cloud") return true;
    return await isCloudConnectedForOrg(organizationId);
  } catch (diagnosticFailure) {
    observeCaughtError(diagnosticFailure, "platform/engine/lib/free-endpoint-default");
    return false;
  }
}
