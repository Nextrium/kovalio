import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { withSharedHostingCeiling } from "./shared-hosting-limits";

const GB = 1024 ** 3;
const docker = (info: object = { MemTotal: 8 * GB, NCPU: 4 }) => ({
  info: vi.fn(async () => info),
});
const on = { KOVALIO_SHARED_HOSTING: "true" };

describe("shared-hosting resource ceiling (Kovalio fork)", () => {
  it("changes nothing on a server that is not shared, or for a trusted project", async () => {
    const daemon = docker();
    expect(await withSharedHostingCeiling(daemon, "p1", null, {})).toBeNull();
    expect(
      await withSharedHostingCeiling(daemon, "p1", null, { ...on, KOVALIO_TRUSTED_PROJECTS: "p1" }),
    ).toBeNull();
    expect(daemon.info).not.toHaveBeenCalled();
  });

  it("caps an unlimited or oversized project at half the memory and all but one CPU", async () => {
    for (const resources of [
      null,
      { memoryMb: 0, cpuCores: 0 },
      { memoryMb: 999_999, cpuCores: 64 },
    ])
      expect(await withSharedHostingCeiling(docker(), "p1", resources, on)).toEqual({
        memoryMb: 4096,
        cpuCores: 3,
      });
  });

  it("keeps a lower limit, and leaves a one-CPU machine usable", async () => {
    expect(
      await withSharedHostingCeiling(
        docker({ MemTotal: 2 * GB, NCPU: 1 }),
        "p1",
        { memoryMb: 512 },
        on,
      ),
    ).toEqual({ memoryMb: 512, cpuCores: 1 });
  });

  it("follows the operator's values, and a typo does not remove the ceiling", async () => {
    const env = { ...on, KOVALIO_MAX_CONTAINER_MEMORY_MB: "1024", KOVALIO_MAX_CONTAINER_CPUS: "0" };
    expect(await withSharedHostingCeiling(docker(), "p1", null, env)).toEqual({
      memoryMb: 1024,
      cpuCores: undefined,
    });
    const typo = {
      ...on,
      KOVALIO_MAX_CONTAINER_MEMORY_MB: "1GB",
      KOVALIO_MAX_CONTAINER_CPUS: "0.5",
    };
    expect(await withSharedHostingCeiling(docker(), "p1", null, typo)).toEqual({
      memoryMb: 4096,
      cpuCores: 0.5,
    });
  });

  it("covers every container created with resource limits", () => {
    const source = readFileSync(new URL("./docker.ts", import.meta.url), "utf8");
    const all = source.match(/\.\.\.dockerResourceLimits\(/g) ?? [];
    expect(all.length).toBeGreaterThan(0);
    expect(
      source.match(/\.\.\.dockerResourceLimits\(await withSharedHostingCeiling\(/g),
    ).toHaveLength(all.length);
  });
});
