/**
 * Kovalio fork: who may use the machine Kovalio itself runs on as a source or a
 * build host?
 *
 * The local deploy TARGET is already limited to the organization that owns the box
 * (see box-org.ts). The same rule covers building on the control plane
 * (`buildStrategy: "local"`) and using one of its folders as a source (`localPath`). Desktop
 * installs run on the user's own computer, and embedding applications apply their
 * own native policy.
 *
 * See FORK_PATCHES.md.
 */
import { AppError } from "@repo/core";
import { isRestrictedProject, sharedHostingEnabled, sharedHostingError } from "@repo/adapters";
import type { ExecutionContext } from "../../context";
import { env } from "../config/env";
import { boxOwningOrgId } from "./box-org";
import { assertPublicHost } from "./ssrf-guard";
import { instanceAuthorization } from "./instance-authorization";

export async function ownsControlPlaneHost(
  organizationId: string | null | undefined,
): Promise<boolean> {
  if (process.env.KOVALIO_NATIVE === "true" || env.DEPLOY_MODE === "desktop") return true;
  if (env.CLOUD_MODE) return false;
  return !!organizationId && organizationId === (await boxOwningOrgId());
}

function refused(): AppError {
  return new AppError(
    "Folders on the Kovalio server are only available to the organization that owns it. Upload the folder or connect a repository instead.",
    403,
    "LOCAL_SOURCE_ACCESS_DENIED",
  );
}

/** Request-time check, before a server folder is read or saved on a project. */
export async function assertServerFolderAccess(ctx: ExecutionContext): Promise<void> {
  if (!(await ownsControlPlaneHost(ctx.organizationId))) throw refused();
  if (sharedHostingEnabled() && !(await instanceAuthorization.allows(ctx)))
    throw sharedHostingError("Deploying from a folder on the server");
}

/** Build-time check for values already stored, whoever saved them. */
export async function assertStoredFolderAllowed(
  project: {
    id: string;
    organizationId: string;
    localPath?: string | null;
  },
  snapshotPath: string | undefined,
): Promise<void> {
  // Uploads and releases use folders Kovalio staged itself, never the project's own value.
  if (!snapshotPath || snapshotPath !== project.localPath) return;
  if (!(await ownsControlPlaneHost(project.organizationId))) throw refused();
  if (isRestrictedProject(project.id))
    throw sharedHostingError("Deploying from a folder on the server");
}

/** A build that would run on the control plane moves to the target server instead. */
export async function permittedBuildStrategy<T extends string>(
  strategy: T,
  project: { id: string; organizationId: string },
): Promise<T | "server"> {
  if (strategy !== "local") return strategy;
  if (isRestrictedProject(project.id)) return "server";
  return (await ownsControlPlaneHost(project.organizationId)) ? strategy : "server";
}

/**
 * An SSH agent or key path is the API process's own identity, so it belongs to the
 * organization that owns the box. Others paste their own key. On a shared server their
 * connections use public addresses.
 */
export async function assertServerConnectionAllowed(
  ctx: Pick<ExecutionContext, "organizationId">,
  settings: {
    sshAuthMethod?: string | null;
    sshKeyPath?: string | null;
    sshHost?: string | null;
    sshJumpHost?: string | null;
  },
): Promise<void> {
  const borrowsIdentity = settings.sshAuthMethod === "agent" || !!settings.sshKeyPath?.trim();
  if (!borrowsIdentity && !sharedHostingEnabled()) return;
  if (await ownsControlPlaneHost(ctx.organizationId)) return;
  if (borrowsIdentity)
    throw new AppError(
      "Keys stored on the Kovalio server are only available to the organization that owns it. Paste this server's private key or use a password.",
      403,
      "SERVER_IDENTITY_ACCESS_DENIED",
    );
  if (settings.sshJumpHost?.trim()) throw sharedHostingError("Connecting through a jump host");
  if (settings.sshHost?.trim()) await assertPublicHost(settings.sshHost.trim());
}
