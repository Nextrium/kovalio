import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assertUploadedSourceAvailable } from "./uploaded-source";

describe("redeploying an uploaded folder (Kovalio fork)", () => {
  it("explains a removed upload, and accepts one that is still there", () => {
    const upload = mkdtempSync(join(tmpdir(), "kovalio-upload-"));
    expect(() =>
      assertUploadedSourceAvailable({ source: "upload", framework: "node", localPath: upload }),
    ).not.toThrow();
    rmSync(upload, { recursive: true });
    expect(() =>
      assertUploadedSourceAvailable({ source: "upload", framework: "node", localPath: upload }),
    ).toThrow("Upload it again");
  });

  it("explains a refreshed deployment, which records no source", () => {
    expect(() =>
      assertUploadedSourceAvailable({ source: "upload", framework: "node", repoUrl: "" }),
    ).toThrow("Upload it again");
  });

  it("leaves other sources alone", () => {
    for (const snapshot of [
      { source: "upload", framework: "docker-compose", localPath: "/tmp/kovalio-upload-gone" },
      { source: "upload", framework: "unknown" },
      { source: "github", framework: "node", repoUrl: "https://example.com/a.git" },
      { source: "upload", framework: "node", releaseImageRef: "nginx:1" },
      { source: "upload", framework: "node", localPath: "/srv/app-that-is-gone" },
    ])
      expect(() => assertUploadedSourceAvailable(snapshot)).not.toThrow();
  });

  it("runs before a redeploy creates anything", () => {
    const source = readFileSync(
      new URL("../modules/deployments/build.service.ts", import.meta.url),
      "utf8",
    );
    const redeploy = source.slice(source.indexOf("export async function redeployBuildSession("));
    const check = redeploy.indexOf("assertUploadedSourceAvailable(meta)");
    expect(check).toBeGreaterThan(0);
    expect(check).toBeLessThan(redeploy.indexOf("meta.resources = "));
  });
});
