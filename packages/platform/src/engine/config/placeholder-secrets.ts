/**
 * Kovalio fork: refuse to boot a server install on the secrets shipped in
 * `.env.example`.
 *
 * Every server install must have its own secrets, whatever its runtime target. Desktop
 * installs are exempt: their API is loopback-only and `apps/api/.env.example` ships
 * DEPLOY_MODE=desktop with the default auth secret. So are test runs
 * (NODE_ENV=test), which import env.ts with no secrets set.
 *
 * See FORK_PATCHES.md.
 */

/** The literal secret values `.env.example` ships with. */
export const PLACEHOLDER_SECRETS: readonly string[] = [
  "change-me-in-production",
  "change-me-32-byte-random-hex",
];

const GUARDED_KEYS = ["BETTER_AUTH_SECRET", "INTERNAL_TOKEN"] as const;

type GuardedEnv = { DEPLOY_MODE?: string; NODE_ENV?: string } & Partial<
  Record<(typeof GUARDED_KEYS)[number], string>
>;

function isPlaceholder(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  return PLACEHOLDER_SECRETS.includes(trimmed) || trimmed.startsWith("change-me");
}

/** The boot error for a server install still on placeholder secrets, or null. */
export function placeholderSecretError(env: GuardedEnv): string | null {
  if (env.DEPLOY_MODE === "desktop" || env.NODE_ENV === "test") return null;
  const offending = GUARDED_KEYS.filter((key) => isPlaceholder(env[key]));
  if (offending.length === 0) return null;
  return (
    `${offending.join(" and ")} still ${offending.length === 1 ? "has" : "have"} the placeholder ` +
    `value from .env.example (DEPLOY_MODE="${env.DEPLOY_MODE ?? "docker"}"). Anyone who can reach ` +
    `this instance could use it to sign sessions or call internal admin routes. Generate each ` +
    `with \`openssl rand -hex 32\`, set it in the environment, and restart.`
  );
}
