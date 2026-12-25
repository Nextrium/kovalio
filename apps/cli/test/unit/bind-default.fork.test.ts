// Fork guard: see src/lib/bind-default.ts and FORK_PATCHES.md.
import { describe, expect, it } from "vitest";
import { defaultBindAddr } from "../../src/lib/bind-default";
import { resolveEnvConfig } from "../../src/lib/compose";

describe("default bind interface", () => {
  it("keeps a new https install on loopback, through the real config resolver", () => {
    const first = resolveEnvConfig({}, { publicUrl: "https://panel.example.com" });
    expect(first.bindAddr).toBe("127.0.0.1");
    // A re-run reads its own .env back and must not reopen the ports.
    const env = {
      KOVALIO_PUBLIC_URL: "https://panel.example.com",
      KOVALIO_BIND_ADDR: first.bindAddr!,
    };
    expect(resolveEnvConfig(env, {}).bindAddr).toBe("127.0.0.1");
  });

  it("keeps the port open where the port is the address, and on existing installs", () => {
    expect(defaultBindAddr("http://192.0.2.10:3001", undefined, "")).toBe("0.0.0.0");
    expect(defaultBindAddr("https://panel.example.com:3001", undefined, "")).toBe("0.0.0.0");
    expect(defaultBindAddr("https://panel.example.com", "https://panel.example.com", "")).toBe(
      "0.0.0.0",
    );
  });

  it("honours an explicit choice", () => {
    expect(defaultBindAddr("https://panel.example.com", undefined, "10.0.0.5")).toBe("10.0.0.5");
  });
});
