/**
 * Kovalio fork: stands in for `lib/control-plane-host` where a test acts as the
 * operator whose organization owns the box. The policy itself is covered by
 * `control-plane-host.fork.test.ts`.
 */
export const ownsControlPlaneHost = async () => true;
export const assertServerFolderAccess = async () => {};
export const assertStoredFolderAllowed = async () => {};
export const permittedBuildStrategy = async <T>(strategy: T) => strategy;
export const assertServerConnectionAllowed = async () => {};
