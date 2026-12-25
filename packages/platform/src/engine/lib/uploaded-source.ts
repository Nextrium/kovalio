/**
 * Kovalio fork: a redeploy of an uploaded folder needs the files that were uploaded.
 * They sit in temporary storage, so an update or a restart of Kovalio removes them, and an
 * environment refresh records no source at all. The build then failed with a raw `tar` or
 * `git` error. Compose projects are left alone: one that only runs images needs no folder.
 * See FORK_PATCHES.md.
 */
import { existsSync } from "node:fs";
import { AppError } from "@repo/core";

interface RedeploySource {
  source?: string | null;
  framework?: string | null;
  localPath?: string | null;
  repoUrl?: string | null;
  releaseImageRef?: string | null;
}

export function assertUploadedSourceAvailable(snapshot: RedeploySource): void {
  const { source, framework, localPath, repoUrl, releaseImageRef } = snapshot;
  if (framework === "docker-compose" || repoUrl || releaseImageRef) return;
  const missing = localPath
    ? /\/kovalio-upload-[^/]+(\/|$)/.test(localPath) && !existsSync(localPath)
    : source === "upload" && !!framework && framework !== "unknown";
  if (!missing) return;
  throw new AppError(
    "The uploaded folder is no longer on the server. Upload it again to rebuild. To apply new environment values only, refresh the deployment instead. The running app is not affected.",
    409,
    "SOURCE_UPLOAD_UNAVAILABLE",
  );
}
