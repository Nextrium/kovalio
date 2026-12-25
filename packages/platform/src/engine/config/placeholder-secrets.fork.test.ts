// Fork guard: a server install must not boot on `.env.example`'s placeholder secrets.
// See FORK_PATCHES.md.
import { afterEach, describe, expect, it, vi } from "vitest";
import { placeholderSecretError } from "./placeholder-secrets";

const STRONG = "a".repeat(64);

describe("placeholderSecretError", () => {
  it("rejects the .env.example INTERNAL_TOKEN on a docker install", () => {
    const error = placeholderSecretError({
      DEPLOY_MODE: "docker",
      BETTER_AUTH_SECRET: STRONG,
      INTERNAL_TOKEN: "change-me-32-byte-random-hex",
    });
    expect(error).toContain("INTERNAL_TOKEN");
    expect(error).not.toContain("BETTER_AUTH_SECRET");
  });

  it("rejects the default auth secret on a bare install", () => {
    expect(
      placeholderSecretError({
        DEPLOY_MODE: "bare",
        BETTER_AUTH_SECRET: "change-me-in-production",
        INTERNAL_TOKEN: STRONG,
      }),
    ).toContain("BETTER_AUTH_SECRET");
  });

  it("treats a missing DEPLOY_MODE as the docker default", () => {
    expect(placeholderSecretError({ INTERNAL_TOKEN: "change-me-32-byte-random-hex" })).toContain(
      "INTERNAL_TOKEN",
    );
  });

  it("allows desktop, whose API is loopback-only", () => {
    expect(
      placeholderSecretError({
        DEPLOY_MODE: "desktop",
        BETTER_AUTH_SECRET: "change-me-in-production",
      }),
    ).toBeNull();
  });

  it("allows test runs, which import env.ts with no secrets set", () => {
    expect(
      placeholderSecretError({ NODE_ENV: "test", INTERNAL_TOKEN: "change-me-32-byte-random-hex" }),
    ).toBeNull();
  });

  it("allows real secrets", () => {
    expect(
      placeholderSecretError({
        DEPLOY_MODE: "docker",
        BETTER_AUTH_SECRET: STRONG,
        INTERNAL_TOKEN: STRONG,
      }),
    ).toBeNull();
  });
});

describe("env.ts refuses to boot on placeholders", () => {
  const saved = { ...process.env };

  afterEach(() => {
    process.env = { ...saved };
    vi.resetModules();
  });

  it("throws at import for a docker install with the .env.example secrets", async () => {
    process.env = {
      ...saved,
      NODE_ENV: "production",
      DEPLOY_MODE: "docker",
      KOVALIO_TARGET: "local",
      BETTER_AUTH_SECRET: "change-me-in-production",
      INTERNAL_TOKEN: "change-me-32-byte-random-hex",
    };
    vi.resetModules();
    await expect(import("./env")).rejects.toThrow(/placeholder/);
  });
});
