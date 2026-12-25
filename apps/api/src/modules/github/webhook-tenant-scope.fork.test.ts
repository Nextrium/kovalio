// Fork guard: see webhook-tenant-scope.ts and FORK_PATCHES.md.
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  env: { GITHUB_WEBHOOK_SECRET: "instance" as string | undefined },
  projects: vi.fn(),
  bindings: vi.fn(),
  sources: vi.fn(),
}));
vi.mock("@repo/db", () => ({
  repos: {
    project: { findByGitRepo: h.projects },
    cloudWebhookBinding: { findByRepo: h.bindings },
  },
}));
vi.mock("@repo/platform/engine/config/env", () => ({ env: h.env }));
vi.mock("@repo/platform/engine/lib/encryption", () => ({
  decrypt: (value: string) => value.replace("enc:", ""),
}));
vi.mock("@repo/platform/engine/modules/webhooks/webhook.service", () => ({
  verifyHmacSha256: (payload: string, secret: string, signature: string) =>
    signature === `sha256=${createHmac("sha256", secret).update(payload).digest("hex")}`,
}));
vi.mock("@repo/platform/engine/modules/github/github-source.service", () => ({
  listGitHubSourcesForWebhook: h.sources,
  readGitHubSourceSecrets: (source: { secret: string }) => ({ webhookSecret: source.secret }),
}));

import { deliveryCovers, resolveDeliveryOrganizations } from "./webhook-tenant-scope";

const payload = JSON.stringify({ repository: { full_name: "acme/shop" } });
const signedWith = (secret: string) =>
  resolveDeliveryOrganizations({
    payload,
    signature: `sha256=${createHmac("sha256", secret).update(payload).digest("hex")}`,
  });

beforeEach(() => {
  h.env.GITHUB_WEBHOOK_SECRET = "instance";
  h.projects.mockResolvedValue([
    { organizationId: "org_a", webhookSecret: "enc:secret-a" },
    { organizationId: "org_b", webhookSecret: "enc:secret-b" },
  ]);
  h.bindings.mockResolvedValue([]);
  h.sources.mockResolvedValue([{ organizationId: "org_c", secret: "secret-c" }]);
});

describe("webhook delivery scope", () => {
  it("covers only the organization whose secret signed it", async () => {
    expect(await signedWith("secret-a")).toEqual(["org_a"]);
    expect(await signedWith("secret-c")).toEqual(["org_c"]);
    expect(await signedWith("unknown")).toEqual([]);
  });

  it("covers every organization for the instance's own App", async () => {
    const all = await signedWith("instance");
    expect(all).toBeUndefined();
    expect(deliveryCovers(all, "org_b")).toBe(true);
  });

  it("denies by default", () => {
    expect(deliveryCovers([], "org_a")).toBe(false);
    expect(deliveryCovers(["org_a"], "org_b")).toBe(false);
    expect(deliveryCovers(["org_a"], null)).toBe(false);
  });

  it("is applied by every handler that finds projects by repository", () => {
    const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
    expect(read("./github.webhook.ts")).toContain("resolveDeliveryOrganizations(");
    expect(
      read("./webhook-push.ts").match(/deliveryCovers\(/g)?.length ?? 0,
    ).toBeGreaterThanOrEqual(3);
    expect(read("./webhook-check-run.ts")).toMatch(/deliveryCovers\(|covers\(/);
  });
});
