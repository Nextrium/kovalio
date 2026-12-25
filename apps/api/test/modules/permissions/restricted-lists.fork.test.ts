// Fork guard: a restricted member can list the projects and deployments they were
// granted, and nothing else. See packages/platform/src/authorization.ts and FORK_PATCHES.md.
import { beforeAll, describe, expect, it } from "vitest";
import { Hono } from "hono";
import { repos } from "@repo/db";
import { db, schema, seedOwner, type SeededOwner } from "../jobs/_harness";
import { seedDeployment, seedProject } from "../../helpers/seed";
import { projectRoutes } from "../../../src/modules/projects/project.routes";
import { deploymentRoutes } from "../../../src/modules/deployments/deployment.routes";
import { handleApiError } from "../../../src/middleware/error-handler";
import { clientIpMiddleware } from "../../../src/middleware/client-ip";

const app = new Hono()
  .onError(handleApiError)
  .use("*", clientIpMiddleware)
  .route("/api/projects", projectRoutes)
  .route("/api/deployments", deploymentRoutes);

let operator: SeededOwner;
let customer: SeededOwner;
let mine: { id: string };
let theirs: { id: string };
const deployments: Record<string, string> = {};

const get = async (path: string) => {
  const response = await app.request(path, {
    headers: { authorization: `Bearer ${customer.token}`, "x-organization-id": operator.orgId },
  });
  return { status: response.status, body: (await response.json()) as any };
};

beforeAll(async () => {
  operator = await seedOwner();
  customer = await seedOwner({ bound: false });
  mine = await seedProject(operator.orgId, { name: "mine" });
  theirs = await seedProject(operator.orgId, { name: "theirs" });
  for (const project of [mine, theirs])
    deployments[project.id] = (
      await seedDeployment({ id: project.id, organizationId: operator.orgId })
    ).id;
  await db.insert(schema.member).values({
    id: `mem_${customer.userId}`,
    organizationId: operator.orgId,
    userId: customer.userId,
    role: "restricted",
    createdAt: new Date(),
  });
});

describe("restricted member lists", () => {
  it("are empty without a grant", async () => {
    expect(await get("/api/projects")).toMatchObject({ status: 200, body: { data: [], total: 0 } });
    expect(await get("/api/deployments")).toMatchObject({
      status: 200,
      body: { data: [], total: 0 },
    });
  });

  it("show the granted project only", async () => {
    await repos.resourceGrant.upsert({
      organizationId: operator.orgId,
      userId: customer.userId,
      resourceType: "project",
      resourceId: mine.id,
      permissions: ["read"],
      grantedByUserId: operator.userId,
    });
    const projects = await get("/api/projects");
    expect(projects.body.data.map((row: { id: string }) => row.id)).toEqual([mine.id]);
    const home = await get("/api/projects/home");
    expect(home.status).toBe(200);
    expect(JSON.stringify(home.body)).not.toContain(theirs.id);
    const history = await get("/api/deployments");
    expect(history.body.data.map((row: { id: string }) => row.id)).toEqual([deployments[mine.id]]);
    expect(history.body.total).toBe(1);
    expect(JSON.stringify(history.body)).not.toContain(theirs.id);
    expect((await get(`/api/deployments?projectId=${mine.id}`)).body.total).toBe(1);
    expect((await get(`/api/deployments?projectId=${theirs.id}`)).status).toBe(404);
  });
});
