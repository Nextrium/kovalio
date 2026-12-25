// Fork guard: the GitHub App callback recognises a manifest redirect without
// `?flow=manifest`, which GitHub refuses in redirect_url. See FORK_PATCHES.md.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isManifestCallback } from "./github-app-callback";

const q = (search: string) => new URLSearchParams(search);

describe("isManifestCallback", () => {
  it("treats GitHub's manifest redirect (code + state, no installation) as the manifest flow", () => {
    expect(isManifestCallback(q("?code=abc&state=s1"))).toBe(true);
  });

  it("keeps an installation callback on the installation flow", () => {
    expect(isManifestCallback(q("?installation_id=42&setup_action=install&state=s1"))).toBe(false);
  });

  it("still honours flow=manifest on links minted before the change", () => {
    expect(isManifestCallback(q("?flow=manifest&code=abc&state=s1"))).toBe(true);
  });
});

describe("the callback page uses it", () => {
  it("decides the flow through isManifestCallback, not a bare flow=manifest check", () => {
    const page = readFileSync(
      new URL("../app/auth/callback/github-app/page.tsx", import.meta.url),
      "utf8",
    );
    expect(page).toContain("isManifestCallback(query)");
    expect(page).not.toMatch(/flow\s*===\s*"manifest"/);
  });
});
