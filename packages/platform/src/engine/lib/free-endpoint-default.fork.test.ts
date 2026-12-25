// Fork guard: a deploy with no route only defaults a free subdomain where one can
// be served; otherwise a self-hosted folder deploy fails with a Cloud error.
// See FORK_PATCHES.md.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ target: "self-hosted", connected: vi.fn() }));

vi.mock("./platform-config", () => ({ platform: () => ({ target: h.target }) }));
vi.mock("./cloud/session", () => ({ isCloudConnectedForOrg: h.connected }));

import { canDefaultFreeEndpoint } from "./free-endpoint-default";

describe("canDefaultFreeEndpoint", () => {
  beforeEach(() => {
    h.target = "self-hosted";
    h.connected.mockReset();
  });

  it("is false on a self-hosted instance not connected to Cloud", async () => {
    h.connected.mockResolvedValue(false);
    expect(await canDefaultFreeEndpoint("org_1")).toBe(false);
  });

  it("is true once the instance is connected to Cloud", async () => {
    h.connected.mockResolvedValue(true);
    expect(await canDefaultFreeEndpoint("org_1")).toBe(true);
  });

  it("is true on the SaaS without asking for a Cloud session", async () => {
    h.target = "cloud";
    expect(await canDefaultFreeEndpoint("org_1")).toBe(true);
    expect(h.connected).not.toHaveBeenCalled();
  });

  it("is false when the Cloud check fails", async () => {
    h.connected.mockRejectedValue(new Error("cloud unreachable"));
    expect(await canDefaultFreeEndpoint("org_1")).toBe(false);
  });
});

describe("requestBuildAccess uses it", () => {
  it("gates the default free endpoint on canDefaultFreeEndpoint", () => {
    const source = readFileSync(
      new URL("../modules/deployments/build.service.ts", import.meta.url),
      "utf8",
    );
    const gate = source.slice(source.indexOf("let nextPublicEndpoints = publicEndpoints;"));
    const block = gate.slice(
      0,
      gate.indexOf("nextPublicEndpoints = [defaultFreeEndpoint(project)];"),
    );
    expect(block).toContain("await canDefaultFreeEndpoint(ctx.organizationId)");
  });
});
