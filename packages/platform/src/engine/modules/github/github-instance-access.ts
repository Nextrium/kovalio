import type { ExecutionContext } from "../../../context";
import { env } from "../../config/env";
import { ownsControlPlaneHost } from "../../lib/control-plane-host";
import { instanceAuthorization } from "../../lib/instance-authorization";

/** A fixed tenant's ownership does not confer the embedding host's Git identity. */
export async function mayUseInstanceGitIdentity(ctx: ExecutionContext): Promise<boolean> {
  if (ctx.scopeMode === "fixed") return instanceAuthorization.allows(ctx, "read");
  // Kovalio fork: the operator's GitHub login belongs to the organization that owns
  // the box, not to every organization on it. See FORK_PATCHES.md.
  return env.CLOUD_MODE || ownsControlPlaneHost(ctx.organizationId);
}
