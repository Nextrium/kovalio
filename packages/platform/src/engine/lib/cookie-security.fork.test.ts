import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { betterAuth } from "better-auth";
import { publicUrlCookieAttributes } from "./cookie-security";

const cookieFor = async (publicUrl: string | undefined) => {
  const ctx = await betterAuth({
    secret: "x".repeat(40),
    advanced: {
      cookiePrefix: "kovalio",
      useSecureCookies: false,
      ...publicUrlCookieAttributes(publicUrl),
    },
  }).$context;
  return ctx.authCookies.sessionToken;
};

describe("Kovalio fork: session cookie security", () => {
  it("marks the cookie Secure on https and keeps its name", async () => {
    const cookie = await cookieFor("https://ops.example.com");
    expect(cookie.attributes.secure).toBe(true);
    expect(cookie.name).toBe("kovalio.session_token");
  });

  it("leaves plain-http and local instances able to sign in", async () => {
    expect((await cookieFor("http://10.0.0.5:3001")).attributes.secure).toBe(false);
    expect((await cookieFor(undefined)).attributes.secure).toBe(false);
  });

  it("is wired into the auth config", () => {
    const source = readFileSync(new URL("./auth.ts", import.meta.url), "utf8");
    expect(source).toContain("...publicUrlCookieAttributes(env.KOVALIO_PUBLIC_URL)");
  });
});
