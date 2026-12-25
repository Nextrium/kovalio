/**
 * Kovalio fork: which organizations may a verified GitHub delivery act on?
 *
 * Each organization can hold its own secret (a project's webhook secret, or its own
 * GitHub App), and a delivery acts for the organization whose secret signed it.
 *
 * A failed lookup throws, so GitHub sees an error and the push can be redelivered.
 * Returns undefined for a delivery signed with the instance's own App secret,
 * which GitHub itself holds; the installation id scopes that one.
 *
 * See FORK_PATCHES.md.
 */
import { repos } from "@repo/db";
import { reportCaughtError as observeCaughtError } from "@repo/core/diagnostics";
import { env } from "@repo/platform/engine/config/env";
import { decrypt } from "@repo/platform/engine/lib/encryption";
import { verifyHmacSha256 } from "@repo/platform/engine/modules/webhooks/webhook.service";
import {
  listGitHubSourcesForWebhook,
  readGitHubSourceSecrets,
} from "@repo/platform/engine/modules/github/github-source.service";

const COMPONENT = "api/modules/github/webhook-tenant-scope";

export async function resolveDeliveryOrganizations(input: {
  payload: string | Buffer;
  signature: string;
  installationId?: number;
  appId?: number;
}): Promise<string[] | undefined> {
  const matches = (read: () => string) => {
    try {
      return verifyHmacSha256(input.payload, read(), input.signature);
    } catch (error) {
      observeCaughtError(error, COMPONENT);
      return false;
    }
  };
  if (env.GITHUB_WEBHOOK_SECRET && matches(() => env.GITHUB_WEBHOOK_SECRET!)) return undefined;

  const organizations = new Set<string>();
  let fullName: unknown;
  try {
    fullName = JSON.parse(input.payload.toString())?.repository?.full_name;
  } catch {
    return [];
  }
  const [owner, repo] = typeof fullName === "string" ? fullName.split("/") : [];
  if (owner && repo) {
    const rows = [
      ...(await repos.project.findByGitRepo(owner, repo)),
      ...(await repos.cloudWebhookBinding.findByRepo(owner, repo)),
    ];
    for (const row of rows) {
      const secret = row.webhookSecret;
      if (secret && row.organizationId && matches(() => decrypt(secret)))
        organizations.add(row.organizationId);
    }
  }
  const sources = await listGitHubSourcesForWebhook({
    installationId: input.installationId,
    appId: input.appId,
  });
  for (const source of sources) {
    if (matches(() => readGitHubSourceSecrets(source).webhookSecret))
      organizations.add(source.organizationId);
  }
  return [...organizations];
}

/** Whether a delivery scoped by {@link resolveDeliveryOrganizations} may act on this organization. */
export function deliveryCovers(
  organizations: readonly string[] | undefined,
  organizationId: string | null | undefined,
): boolean {
  return (
    organizations === undefined || (!!organizationId && organizations.includes(organizationId))
  );
}
