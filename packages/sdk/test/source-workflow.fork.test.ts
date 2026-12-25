import { describe, expect, it, vi } from "vitest";
import { deploySourceWorkflow } from "../src/source-workflow";

const scan = {
  name: "hello-node",
  stack: "node",
  projectType: "app",
  packageManager: "npm",
  installCommand: "",
  buildCommand: "",
  startCommand: "npm start",
  buildImage: "node:22",
  outputDirectory: "",
  rootDirectory: "",
  port: 3000,
  publicEndpoints: [{ customDomain: "app.example.com", domainType: "custom" }],
};

function client(created: boolean) {
  const ensure = vi.fn(async (_input: any) => ({ success: true, project_id: "proj_1", created }));
  const ship = {
    sources: { stage: async () => ({ sessionId: "s1" }), scan: async () => scan },
    projects: { ensure },
    deployments: { buildAccess: async () => ({ deployment_id: "dep_1", project_id: "proj_1" }) },
  };
  return { ensure, ship: ship as unknown as Parameters<typeof deploySourceWorkflow>[0] };
}
const source = { type: "directory" as const, path: "/tmp/app" };

describe("folder deploy (Kovalio fork)", () => {
  it("uses the name the caller asked for, not the one in package.json", async () => {
    const { ship, ensure } = client(false);
    await deploySourceWorkflow(ship, { source, name: "shop" });
    expect(ensure.mock.calls[0][0].name).toBe("shop");
  });

  it("falls back to the detected name", async () => {
    const { ship, ensure } = client(false);
    await deploySourceWorkflow(ship, { source });
    expect(ensure.mock.calls[0][0].name).toBe("hello-node");
  });

  it("applies declared domains to a new project", async () => {
    const { ship, ensure } = client(true);
    await deploySourceWorkflow(ship, { source, name: "shop" });
    expect(ensure).toHaveBeenCalledTimes(2);
    expect(ensure.mock.calls[1][0]).toMatchObject({
      projectId: "proj_1",
      publicEndpoints: [{ ...scan.publicEndpoints[0], port: 3000 }],
    });
  });

  it("leaves the domains of an existing project alone", async () => {
    const { ship, ensure } = client(false);
    await deploySourceWorkflow(ship, { source, name: "shop" });
    expect(ensure).toHaveBeenCalledTimes(1);
    expect(ensure.mock.calls[0][0].publicEndpoints).toBeUndefined();
  });
});
