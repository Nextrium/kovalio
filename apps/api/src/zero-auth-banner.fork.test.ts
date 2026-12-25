// Fork guard: the zero-auth boot alarm uses the same conditions as the guard that
// decides it (middleware/zero-auth-guard.ts). See FORK_PATCHES.md.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("raises the zero-auth alarm only when zero-auth can be reached", () => {
  const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
  const banner = read("./server.ts").split("!!! ZERO-AUTH ENABLED")[0]!.slice(-900);
  const guard = read("./middleware/zero-auth-guard.ts");
  for (const flag of ["KOVALIO_ALLOW_ZERO_AUTH", "KOVALIO_REQUIRE_AUTH", "KOVALIO_PUBLIC_URL"]) {
    expect(guard).toContain(`env.${flag}`);
    expect(banner).toContain(`env.${flag}`);
  }
});
