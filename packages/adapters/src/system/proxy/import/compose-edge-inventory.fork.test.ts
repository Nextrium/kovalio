import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PassThrough } from "node:stream";

import type { CommandExecutor } from "../../../types";
import { HostChannelUnavailableError } from "../../errors";
import { scanKovalioEdgeStrict } from "./nginx";

/**
 * Kovalio fork patch: the strict edge scan proves a compose edge over the Docker
 * socket. See FORK_PATCHES.md.
 *
 * The raw-compose api has no Docker CLI and, without a host channel, a "This
 * Server" executor that refuses every command. Every deploy failed port
 * allocation with "neither Docker nor bare OpenResty inventory is available".
 */

const daemon = vi.hoisted(() => ({
  inspect: null as null | (() => Promise<unknown>),
  dump: "",
  constructed: 0,
}));

vi.mock("dockerode", () => ({
  default: class FakeDocker {
    modem = {
      demuxStream: (s: PassThrough, out: PassThrough) => {
        if (daemon.dump) out.write(daemon.dump);
        s.resume();
      },
    };
    constructor() {
      daemon.constructed += 1;
    }
    getContainer() {
      return {
        inspect: () => daemon.inspect!(),
        exec: async () => ({
          start: async () => {
            const stream = new PassThrough();
            setImmediate(() => stream.end());
            return stream;
          },
          inspect: async () => ({ Running: false, ExitCode: 0 }),
        }),
      };
    }
  },
}));

/** What `unavailableExecutor` hands a deploy when no host channel is configured. */
const refusing = {
  exec: vi.fn(async () => {
    throw new HostChannelUnavailableError("not_configured", "no host channel");
  }),
} as unknown as CommandExecutor;

const running =
  (image = "ghcr.io/nextrium/kovalio-edge:latest") =>
  async () => ({
    Config: { Image: image },
    State: { Running: true, Status: "running" },
  });

const SITE = `server {
  listen 80;
  server_name app.example.com;
  location / { proxy_pass http://127.0.0.1:23000; }
}`;

beforeEach(() => {
  vi.stubEnv("KOVALIO_EDGE_MODE", "docker");
  vi.stubEnv("KOVALIO_EDGE_CONTAINER", "kovalio-edge");
  daemon.inspect = running();
  daemon.dump = SITE;
  daemon.constructed = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("scanKovalioEdgeStrict — compose docker-edge without a host channel", () => {
  it("reads the running edge over the Docker socket", async () => {
    const scan = await scanKovalioEdgeStrict(refusing);
    expect(scan.loopbackUpstreamPorts).toEqual(new Set([23_000]));
  });

  it("rejects a missing edge container instead of reading it as empty", async () => {
    daemon.inspect = async () => {
      throw Object.assign(new Error("no such container"), { statusCode: 404 });
    };
    await expect(scanKovalioEdgeStrict(refusing)).rejects.toThrow(/no running Kovalio edge/);
  });

  it("rejects a stopped edge container", async () => {
    daemon.inspect = async () => ({ Config: { Image: "kovalio-edge" }, State: { Running: false } });
    await expect(scanKovalioEdgeStrict(refusing)).rejects.toThrow(/not running/);
  });

  it("rejects when the socket can't inspect the edge", async () => {
    daemon.inspect = async () => {
      throw new Error("connect ENOENT /var/run/docker.sock");
    };
    await expect(scanKovalioEdgeStrict(refusing)).rejects.toThrow(/Docker socket inspect failed/);
  });

  it("rejects a renamed container that isn't running our image", async () => {
    vi.stubEnv("KOVALIO_EDGE_CONTAINER", "proxy");
    daemon.inspect = running("nginx:latest");
    await expect(scanKovalioEdgeStrict(refusing)).rejects.toThrow(/not a Kovalio edge/);
  });

  it("rejects an empty config dump", async () => {
    daemon.dump = "";
    await expect(scanKovalioEdgeStrict(refusing)).rejects.toThrow(/config dump was empty/);
  });

  it("leaves SSH targets and non-compose installs on the CLI path", async () => {
    const sshDown = {
      exec: vi.fn().mockRejectedValue(new Error("ssh timeout")),
    } as unknown as CommandExecutor;
    await expect(scanKovalioEdgeStrict(sshDown)).rejects.toThrow(/neither Docker nor bare/);

    vi.stubEnv("KOVALIO_EDGE_MODE", "");
    await expect(scanKovalioEdgeStrict(refusing)).rejects.toThrow(/neither Docker nor bare/);
    expect(daemon.constructed).toBe(0);
  });
});
