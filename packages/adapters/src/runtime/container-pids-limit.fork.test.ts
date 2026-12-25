import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { containerPidsLimit, DEFAULT_CONTAINER_PIDS_LIMIT } from "./container-pids-limit";

describe("Kovalio fork: container PID ceiling", () => {
  it("applies by default and survives an invalid override", () => {
    for (const raw of [undefined, "", "  ", "lots", "-1", "1.5"])
      expect(containerPidsLimit(raw)).toEqual({ PidsLimit: DEFAULT_CONTAINER_PIDS_LIMIT });
  });

  it("can be changed or removed by the operator", () => {
    expect(containerPidsLimit("512")).toEqual({ PidsLimit: 512 });
    expect(containerPidsLimit("0")).toEqual({});
  });

  it("covers every place an app container is created with resource limits", () => {
    const source = readFileSync(new URL("./docker.ts", import.meta.url), "utf8");
    const limits = source.match(/\.\.\.dockerResourceLimits\(/g) ?? [];
    const pids = source.match(/\.\.\.containerPidsLimit\(\)/g) ?? [];
    expect(limits.length).toBeGreaterThan(0);
    expect(pids).toHaveLength(limits.length);
  });
});
