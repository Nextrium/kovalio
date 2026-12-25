/**
 * Kovalio fork: hostnames a project may not claim.
 *
 * The dashboard's own hostname is taken by the instance, whether or not a self-app
 * domain row exists for it. And `externalIngress` marks a domain verified on the
 * caller's word, which suits an operator adding their own domain but not a customer
 * on a shared server.
 *
 * See FORK_PATCHES.md.
 */
import { ConflictError } from "@repo/core";
import { isRestrictedProject, sharedHostingError } from "@repo/adapters";
import type { ExecutionContext } from "../../../context";
import { isDashboardHostname } from "../../lib/reserved-hostname";
import { instanceAuthorization } from "../../lib/instance-authorization";

export async function assertHostnameClaimAllowed(
  ctx: ExecutionContext,
  projectId: string,
  hostname: string,
  externalIngress: boolean | undefined,
): Promise<void> {
  const claimsDashboard = isDashboardHostname(hostname);
  const skipsProof = !!externalIngress && isRestrictedProject(projectId);
  if (!claimsDashboard && !skipsProof) return;
  if (await instanceAuthorization.allows(ctx)) return;
  if (claimsDashboard) throw new ConflictError(`Domain "${hostname}" is already in use`);
  throw sharedHostingError("Marking a domain as handled by an external proxy");
}
