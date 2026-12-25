import { describe, expect, it, vi } from "vitest";
import { BareRuntime } from "./bare";
import { BARE_HOST_DIRS } from "./bare-host-dirs";
import { probeOutput } from "../system/environment.fixtures";
import type { BuildConfig, CommandExecutor } from "../types";

vi.mock("../toolchain", () => ({
  checkToolchainForStack: async () => ({ ready: true }),
  installTools: vi.fn(),
}));

/** A host where /opt/kovalio is root-owned until sudo hands a directory over. */
function host(login: "root" | "sudo") {
  const owned = new Set<string>();
  const events: string[] = [];
  const canWrite = (path: string) =>
    login === "root" || [...owned].some((dir) => path === dir || path.startsWith(`${dir}/`));
  const executor = {
    exec: vi.fn(async (command: string) => {
      if (command.includes("opsh_begin"))
        return login === "root"
          ? probeOutput({ uid: "0", user: "root", home: "/root" })
          : probeOutput({ uid: "1000", user: "deploy", home: "/home/deploy", sudo: "y" });
      if (command === "id -un") return login === "root" ? "root\n" : "deploy\n";
      if (command.startsWith("sudo -n ")) {
        const dir = command.replace(/'\\''/g, "'").match(/p='([^']+)'/)?.[1];
        if (dir) owned.add(dir);
        events.push(`own ${dir}`);
        return "";
      }
      const probe = command.match(/^mkdir -p '([^']+)' && \[ -w /)?.[1];
      if (probe && !canWrite(probe)) throw new Error(`mkdir: ${probe}: Permission denied`);
      return "";
    }),
    streamExec: vi.fn(async () => ({ code: 0, output: "" })),
    mkdir: vi.fn(async (path: string) => {
      if (!canWrite(path))
        throw new Error(`mkdir: cannot create directory '${path}': Permission denied`);
      events.push(`mkdir ${path}`);
    }),
    rm: vi.fn(async () => {}),
    exists: vi.fn(async () => false),
    writeFile: vi.fn(async () => {}),
    readFile: vi.fn(async () => ""),
    dispose: vi.fn(async () => {}),
  } as unknown as CommandExecutor;
  return { executor, events, owned };
}

const build = (executor: CommandExecutor) =>
  new BareRuntime({ executor, prepareSource: async () => true }).build({
    projectId: "project",
    sessionId: "bld_1",
    stack: "node",
    packageManager: "npm",
    installCommand: "",
    buildCommand: "",
    startCommand: "node server.js",
    envVars: {},
  } as unknown as BuildConfig);

describe("Kovalio fork: bare builds on a non-root sudo login", () => {
  it("takes ownership of the working directories before staging the build", async () => {
    const { executor, events, owned } = host("sudo");
    await build(executor);
    expect([...owned]).toEqual(BARE_HOST_DIRS.map((dir) => `/opt/kovalio/${dir}`));
    expect(events).toContain("mkdir /opt/kovalio/.builds/bld_1");
    expect(owned.has("/opt/kovalio")).toBe(false);
  });

  it("changes nothing for a root login", async () => {
    const { executor, events } = host("root");
    await build(executor);
    expect(events.filter((event) => event.startsWith("own"))).toEqual([]);
    expect(events).toContain("mkdir /opt/kovalio/.builds/bld_1");
  });
});
