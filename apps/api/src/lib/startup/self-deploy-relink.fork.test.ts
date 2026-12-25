import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Verified live: re-running `kovalio up` failed the route and certificate step with
// "Host port 3001 is already reserved on local".
it("links the dashboard container again before provisioning its route (Kovalio fork)", () => {
  const source = readFileSync(new URL("./self-deploy.ts", import.meta.url), "utf8");
  const step = source.slice(source.indexOf('progress.onStep?.("route", "installing")'));
  const link = step.indexOf("await linkSelfAppServices(projectId, project.activeDeploymentId)");
  expect(link).toBeGreaterThan(0);
  expect(link).toBeLessThan(step.indexOf("reapplyProjectLiveRoutes("));
});
