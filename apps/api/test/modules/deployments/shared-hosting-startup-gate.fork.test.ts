import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  resolveReadinessGate,
  runReadinessGate,
} from "@repo/platform/engine/modules/deployments/readiness-gate";

const read = (path: string) =>
  readFileSync(
    new URL(
      `../../../../../packages/platform/src/engine/modules/deployments/${path}`,
      import.meta.url,
    ),
    "utf8",
  );

describe("startup watch on a shared server (Kovalio fork)", () => {
  it("fails a crash-looping release, so the previous one is restored", async () => {
    const gate = resolveReadinessGate(
      { onFailure: "warn", stabilization: false },
      { sharedHosting: true },
    );
    await expect(
      runReadinessGate({
        gate,
        stabilize: async () => '"web" restarted 3 times',
        onWarn: vi.fn(),
        log: vi.fn(),
      }),
    ).rejects.toThrow("restarted 3 times");
  });

  it("stays opt-in on a server that is not shared", () => {
    expect(resolveReadinessGate(null, { sharedHosting: false }).active).toBe(false);
  });

  it("covers single apps and compose services", () => {
    expect(read("build-pipeline.ts")).toContain(
      "sharedHosting: sharedHostingEnabled() && !isStaticFileServe",
    );
    expect(read("compose/deploy.service.ts")).toContain("sharedHosting: sharedHostingEnabled()");
  });
});
