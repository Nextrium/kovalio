// Fork guard: see control-plane-host.ts, reserved-hostname.ts, hostname-claims.ts and FORK_PATCHES.md.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  env: {
    CLOUD_MODE: false,
    DEPLOY_MODE: "docker",
    KOVALIO_PUBLIC_URL: "https://Panel.example.com",
  } as Record<string, unknown>,
  box: vi.fn(async () => "org_box"),
  admin: vi.fn(async () => false),
  publicHost: vi.fn(async (_host: string) => {}),
}));
vi.mock("../config/env", () => ({ env: h.env }));
vi.mock("./box-org", () => ({ boxOwningOrgId: h.box }));
vi.mock("./ssrf-guard", () => ({ assertPublicHost: h.publicHost }));
vi.mock("./instance-authorization", () => ({ instanceAuthorization: { allows: h.admin } }));

import {
  assertServerConnectionAllowed,
  assertServerFolderAccess,
  assertStoredFolderAllowed,
  ownsControlPlaneHost,
  permittedBuildStrategy,
} from "./control-plane-host";
import { assertValidCustomDomains } from "./custom-domain-guard";
import { assertHostnameClaimAllowed } from "../modules/domains/hostname-claims";

const box = { organizationId: "org_box" } as never;
const tenant = { organizationId: "org_tenant" } as never;
const project = (organizationId: string) => ({ id: "p1", organizationId, localPath: "/srv/app" });

beforeEach(() => {
  vi.stubEnv("KOVALIO_SHARED_HOSTING", "");
  vi.stubEnv("KOVALIO_NATIVE", "");
  h.admin.mockResolvedValue(false);
  h.publicHost.mockReset().mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe("control-plane host", () => {
  it("belongs to one organization", async () => {
    expect(await ownsControlPlaneHost("org_box")).toBe(true);
    expect(await ownsControlPlaneHost("org_tenant")).toBe(false);
    expect(await ownsControlPlaneHost(null)).toBe(false);
  });

  it("refuses its folders to everyone else, at request time and at build time", async () => {
    await assertServerFolderAccess(box);
    await expect(assertServerFolderAccess(tenant)).rejects.toMatchObject({
      code: "LOCAL_SOURCE_ACCESS_DENIED",
    });
    await assertStoredFolderAllowed(project("org_box"), "/srv/app");
    await assertStoredFolderAllowed(project("org_tenant"), "/tmp/staged-upload");
    await expect(
      assertStoredFolderAllowed(project("org_tenant"), "/srv/app"),
    ).rejects.toMatchObject({ code: "LOCAL_SOURCE_ACCESS_DENIED" });
  });

  it("moves other organizations' builds off it", async () => {
    expect(await permittedBuildStrategy("local", project("org_box"))).toBe("local");
    expect(await permittedBuildStrategy("local", project("org_tenant"))).toBe("server");
    vi.stubEnv("KOVALIO_SHARED_HOSTING", "true");
    expect(await permittedBuildStrategy("local", project("org_box"))).toBe("server");
  });

  it("does not lend its SSH identity", async () => {
    await assertServerConnectionAllowed(box, { sshAuthMethod: "agent" });
    await assertServerConnectionAllowed(tenant, { sshAuthMethod: "key", sshHost: "10.0.0.2" });
    for (const settings of [
      { sshAuthMethod: "agent" },
      { sshAuthMethod: "key", sshKeyPath: "/root/.ssh/id" },
    ])
      await expect(assertServerConnectionAllowed(tenant, settings)).rejects.toMatchObject({
        code: "SERVER_IDENTITY_ACCESS_DENIED",
      });
  });

  it("does not reach private addresses for a tenant on a shared server", async () => {
    vi.stubEnv("KOVALIO_SHARED_HOSTING", "true");
    h.publicHost.mockRejectedValue(new Error("private"));
    await expect(assertServerConnectionAllowed(tenant, { sshHost: "10.0.0.2" })).rejects.toThrow(
      "private",
    );
    await expect(
      assertServerConnectionAllowed(tenant, { sshHost: "x.example", sshJumpHost: "10.0.0.1" }),
    ).rejects.toThrow();
    await assertServerConnectionAllowed(box, { sshHost: "10.0.0.2" });
  });

  it("is wired into every entry point", () => {
    const uses = (file: string, name: string) =>
      readFileSync(new URL(`../modules/${file}`, import.meta.url), "utf8").match(
        new RegExp(`${name}\\(`, "g"),
      )?.length ?? 0;
    expect(uses("system/server.operations.ts", "assertServerConnectionAllowed")).toBe(2);
    expect(uses("system/server-check.operations.ts", "assertServerConnectionAllowed")).toBe(1);
    expect(uses("migration/migration-sources.ts", "assertServerConnectionAllowed")).toBe(1);
    expect(uses("projects/project-local.operations.ts", "assertServerFolderAccess")).toBe(1); // scan and import share it
    expect(
      uses("projects/project.operations.ts", "assertServerFolderAccess"),
    ).toBeGreaterThanOrEqual(1);
    expect(
      uses("deployments/build.operations.ts", "assertServerFolderAccess"),
    ).toBeGreaterThanOrEqual(1);
    expect(uses("deployments/build-pipeline.ts", "assertStoredFolderAllowed")).toBe(1);
    expect(uses("deployments/build-pipeline.ts", "permittedBuildStrategy")).toBe(1);
    expect(uses("domains/domain.service.ts", "assertHostnameClaimAllowed")).toBe(1);
    expect(uses("backup-destinations/destination.service.ts", "sharedHostingEnabled")).toBe(1);
    expect(uses("github/github.app-client.ts", "sharedHostingEnabled")).toBe(1);
  });
});

describe("hostname claims", () => {
  const route = [{ domainType: "custom", customDomain: "panel.example.com" }];

  it("keeps the dashboard's hostname for the instance", async () => {
    await expect(
      assertHostnameClaimAllowed(tenant, "p1", "panel.example.com", false),
    ).rejects.toThrow(/already in use/);
    await assertHostnameClaimAllowed(tenant, "p1", "shop.example.com", false);
    h.admin.mockResolvedValue(true);
    await assertHostnameClaimAllowed(box, "p1", "panel.example.com", false);
    expect(() => assertValidCustomDomains(route)).not.toThrow();
    vi.stubEnv("KOVALIO_SHARED_HOSTING", "true");
    expect(() => assertValidCustomDomains(route)).toThrow(/already in use/);
    expect(() => assertValidCustomDomains(route, { known: ["panel.example.com"] })).not.toThrow();
  });

  it("does not take a customer's word for a verified domain", async () => {
    await assertHostnameClaimAllowed(tenant, "p1", "shop.example.com", true);
    vi.stubEnv("KOVALIO_SHARED_HOSTING", "true");
    await expect(
      assertHostnameClaimAllowed(tenant, "p1", "shop.example.com", true),
    ).rejects.toMatchObject({ code: "SHARED_HOSTING_RESTRICTED" });
  });
});
