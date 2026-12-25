// Fork guard: GitHub rejects a manifest whose redirect_url carries a query string
// ("redirect_url must be a valid URL"), so `state` must ride on the form action.
// See FORK_PATCHES.md.
import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ stateCreate: vi.fn() }));

vi.mock("@repo/db", () => ({
  repos: {
    gitSource: { nameTaken: vi.fn(async () => false) },
    githubInstallState: { create: h.stateCreate, purgeExpired: vi.fn(async () => 0) },
  },
}));
vi.mock("@repo/platform/engine/lib/public-url", () => ({
  getInstanceReachability: vi.fn(async () => ({ configured: true, url: "https://ship.example" })),
  resolveDashboardPublicUrl: vi.fn(() => "https://ship.example"),
  sharedWebhookUrl: vi.fn(() => "https://ship.example/api/proxy/api/webhooks/github"),
}));

import { beginGitHubManifestFlow } from "@repo/platform/engine/modules/github/github-source.service";

describe("GitHub App manifest flow", () => {
  it("sends a redirect_url with no query string and carries state on the form action", async () => {
    const ctx = { userId: "user_1", organizationId: "org_1", role: "owner" } as any;
    const result = await beginGitHubManifestFlow(ctx, { name: "Fork Guard" });

    const redirect = new URL(String(result.manifest.redirect_url));
    expect(redirect.search).toBe("");
    expect(redirect.href).toBe("https://ship.example/auth/callback/github-app");

    const action = new URL(result.url);
    expect(`${action.origin}${action.pathname}`).toBe("https://github.com/settings/apps/new");
    const storedState = h.stateCreate.mock.calls[0][0].state as string;
    expect(action.searchParams.get("state")).toBe(storedState);
  });
});
