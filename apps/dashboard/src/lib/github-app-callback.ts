/**
 * Kovalio fork: which GitHub App callback is this?
 *
 * GitHub rejects a manifest whose redirect_url carries a query string
 * ("redirect_url must be a valid URL"), so the manifest redirect can no longer
 * name its own flow with `?flow=manifest`. It comes back with `code` + `state`;
 * an installation comes back with `installation_id`. `flow=manifest` is still
 * honoured for links minted before the change. See FORK_PATCHES.md.
 */
export function isManifestCallback(query: URLSearchParams): boolean {
  return query.get("flow") === "manifest" || (!!query.get("code") && !query.get("installation_id"));
}
