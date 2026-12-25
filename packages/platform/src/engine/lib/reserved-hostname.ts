/**
 * Kovalio fork: the dashboard's own hostname belongs to the instance, whether or not
 * a domain row exists for it.
 *
 * See FORK_PATCHES.md.
 */
import { ConflictError } from "@repo/core";
import { sharedHostingEnabled } from "@repo/adapters";
import { env } from "../config/env";

export function isDashboardHostname(hostname: string): boolean {
  if (!env.KOVALIO_PUBLIC_URL) return false;
  try {
    return new URL(env.KOVALIO_PUBLIC_URL.trim()).hostname.toLowerCase() === hostname.toLowerCase();
  } catch {
    return false; // env.ts already refuses a malformed value at boot
  }
}

/**
 * For write paths that carry no caller identity. Only on a shared server, because an
 * operator may route the dashboard through one of their own projects.
 */
export function assertHostnameNotReserved(hostname: string): void {
  if (sharedHostingEnabled() && isDashboardHostname(hostname))
    throw new ConflictError(`Domain "${hostname}" is already in use`);
}
