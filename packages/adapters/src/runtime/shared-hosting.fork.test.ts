// Fork guard: see shared-hosting.ts and FORK_PATCHES.md.
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  assertBindsAllowed,
  assertHostProcessAllowed,
  assertNamespacesAllowed,
  assertPortsAllowed,
  assertReplaceAllowed,
  assertServerFolderAllowed,
  isRestrictedProject,
} from "./shared-hosting";
import { assertNoEscapingSymlinks } from "./static-symlinks";
import { compileVercelRouting } from "../infra/vercel-routing";

const REFUSED = { code: "SHARED_HOSTING_RESTRICTED" };
const docker = (containers: unknown[] = [], owner?: string) =>
  ({
    listContainers: async () => containers,
    getContainer: () => ({
      inspect: async () => ({ Config: { Labels: owner ? { "kovalio.project": owner } : {} } }),
    }),
  }) as never;

afterEach(() => vi.unstubAllEnvs());

describe("shared hosting off (default)", () => {
  it("changes nothing", async () => {
    vi.stubEnv("KOVALIO_SHARED_HOSTING", "");
    await assertBindsAllowed(docker(), "p1", ["/:/host"]);
    await assertNamespacesAllowed(docker([], "p2"), "p1", { network: "container:x" });
    assertHostProcessAllowed("p1");
    assertPortsAllowed("p1", { "80/tcp": [{ HostIp: "0.0.0.0" }] });
  });
});

describe("shared hosting on", () => {
  beforeEach(() => {
    vi.stubEnv("KOVALIO_SHARED_HOSTING", "true");
    vi.stubEnv("KOVALIO_TRUSTED_PROJECTS", "mine, other");
  });

  it("exempts only the listed projects", () => {
    expect(isRestrictedProject("mine")).toBe(false);
    expect(isRestrictedProject("other")).toBe(false);
    expect(isRestrictedProject("min")).toBe(true);
    expect(isRestrictedProject("")).toBe(true);
  });

  it("refuses host paths and other projects' volumes", async () => {
    for (const bind of ["/:/host", "/var/run/docker.sock:/s", "./data:/d", "../x:/d", "~/x:/d"])
      await expect(assertBindsAllowed(docker(), "p1", [bind])).rejects.toMatchObject(REFUSED);
    const theirs = [{ Labels: { "kovalio.project": "p2" }, Mounts: [{ Name: "db" }] }];
    await expect(assertBindsAllowed(docker(theirs), "p1", ["db:/d"])).rejects.toMatchObject(
      REFUSED,
    );
    const unlabelled = [{ Labels: {}, Mounts: [{ Name: "kovalio_postgres_data" }] }];
    await expect(
      assertBindsAllowed(docker(unlabelled), "p1", ["kovalio_postgres_data:/d"]),
    ).rejects.toMatchObject(REFUSED);
    const own = [{ Labels: { "kovalio.project": "p1" }, Mounts: [{ Name: "db" }] }];
    await assertBindsAllowed(docker(own), "p1", ["db:/d"]);
  });

  it("mounts this project's generated config files, read-only", async () => {
    const root = "/var/lib/kovalio/app-config";
    await assertBindsAllowed(docker(), "p1", [`${root}/p1/kong/etc/kong.yml:/etc/kong.yml:ro`]);
    for (const bind of [
      `${root}/p1/kong/x:/x`,
      `${root}/p1/kong/x:/x:rw`,
      `${root}/p2/kong/x:/x:ro`,
      `${root}/p1/../p2/x:/x:ro`,
      `${root}/p1/../../../..:/x:ro`,
    ])
      await expect(assertBindsAllowed(docker(), "p1", [bind])).rejects.toMatchObject(REFUSED);
  });

  it("refuses namespaces, replacement and ports outside the project", async () => {
    for (const network of ["host", "container:x"])
      await expect(
        assertNamespacesAllowed(docker([], "p2"), "p1", { network }),
      ).rejects.toMatchObject(REFUSED);
    await expect(
      assertNamespacesAllowed(docker([], "p1"), "p1", { pid: "host" }),
    ).rejects.toMatchObject(REFUSED);
    await assertNamespacesAllowed(docker([], "p1"), "p1", { network: "container:x" });
    expect(() => assertReplaceAllowed("p1", { Config: { Labels: {} } })).toThrow();
    assertReplaceAllowed("p1", { Config: { Labels: { "kovalio.project": "p1" } } });
    for (const HostIp of ["0.0.0.0", "", undefined])
      expect(() => assertPortsAllowed("p1", { "80/tcp": [{ HostIp }] })).toThrow();
    assertPortsAllowed("p1", { "80/tcp": [{ HostIp: "127.0.0.1" }] });
    expect(() => assertHostProcessAllowed("p1")).toThrow();
    expect(() => assertServerFolderAllowed("p1")).toThrow();
  });

  it("refuses a service before the running one is stopped", () => {
    const deploy = readFileSync(
      new URL(
        "../../../platform/src/engine/modules/deployments/compose/deploy.service.ts",
        import.meta.url,
      ),
      "utf8",
    );
    const check = deploy.indexOf("runtime.assertServiceAllowed(");
    expect(check).toBeGreaterThan(0);
    expect(check).toBeLessThan(deploy.indexOf("before service cutover"));
    expect(check).toBeLessThan(deploy.indexOf("runDeployPipeline("));
  });

  it("is wired into every runtime entry point", () => {
    const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
    const count = (source: string, name: string) =>
      source.match(new RegExp(`${name}\\(`, "g"))?.length ?? 0;
    const dockerSource = read("./docker.ts");
    expect(count(dockerSource, "assertBindsAllowed")).toBe(2);
    expect(count(dockerSource, "assertServiceAllowed")).toBe(1);
    expect(count(dockerSource, "assertNamespacesAllowed")).toBeGreaterThan(0);
    expect(count(dockerSource, "assertPortsAllowed")).toBeGreaterThan(0);
    expect(count(dockerSource, "assertReplaceAllowed")).toBeGreaterThan(0);
    expect(count(dockerSource, "assertNoEscapingSymlinks")).toBe(1);
    expect(count(read("./bare.ts"), "assertHostProcessAllowed")).toBe(3);
    expect(count(read("./local-build.ts"), "assertHostProcessAllowed")).toBe(1);
  });
});

describe("rewrites to private addresses", () => {
  const skipped = (destination: string) =>
    compileVercelRouting({ rewrites: [{ source: "/x", destination }] } as never).skipped.length;

  it("stay on public addresses", () => {
    vi.stubEnv("KOVALIO_SHARED_HOSTING", "");
    expect(skipped("http://169.254.169.254/latest")).toBe(1);
    expect(skipped("http://10.0.0.5/api")).toBe(0);
    vi.stubEnv("KOVALIO_SHARED_HOSTING", "true");
    for (const url of ["http://10.0.0.5/api", "http://127.0.0.1:9145/", "http://localhost:4000/"])
      expect(skipped(url)).toBe(1);
    expect(skipped("https://api.example.com/x")).toBe(0);
  });
});

describe("static output links", () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "static-links-"));
    await mkdir(join(root, "site/assets"), { recursive: true });
    await writeFile(join(root, "site/index.html"), "x");
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  // The remote variant runs the same shell command a real server would.
  const shell = {
    exec: async (command: string) =>
      (await import("node:child_process")).execFileSync("sh", ["-c", command], {
        encoding: "utf8",
      }),
  };

  it.each([
    ["local", null],
    ["remote", shell],
  ])("accepts inner links and refuses outside ones (%s)", async (_n, executor) => {
    const site = join(root, "site");
    await symlink("../index.html", join(site, "assets/home.html"));
    await assertNoEscapingSymlinks(site, executor);
    for (const target of ["../../other", "/etc/passwd"]) {
      await symlink(target, join(site, "assets/leak"));
      await expect(assertNoEscapingSymlinks(site, executor)).rejects.toThrow(/leaves it/);
      await rm(join(site, "assets/leak"));
    }
  });
});
