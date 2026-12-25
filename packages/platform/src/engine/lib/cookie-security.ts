/**
 * Kovalio fork: `Secure` on Better Auth's own cookies when the instance is served
 * over https.
 *
 * `auth.ts` pins `useSecureCookies: false` whenever KOVALIO_PUBLIC_URL is set, to
 * keep the cookie name stable (`true` would add the `__Secure-` prefix and sign
 * everyone out). That also dropped the `Secure` attribute on https instances, so
 * the session cookie could travel over plain http. Setting the attribute alone
 * keeps the name. The rule matches `setSessionCookie` in apps/api, which mints the
 * same cookie on the other sign-in paths.
 *
 * See FORK_PATCHES.md.
 */
export function publicUrlCookieAttributes(publicUrl: string | undefined): {
  defaultCookieAttributes?: { secure: true };
} {
  return publicUrl?.trim().toLowerCase().startsWith("https://")
    ? { defaultCookieAttributes: { secure: true } }
    : {};
}
