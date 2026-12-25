/**
 * Kovalio fork: which interface a public install publishes the API and dashboard on.
 *
 * Upstream uses 0.0.0.0 as soon as a public URL is set. A new install on an https domain
 * is fronted by the edge on the same
 * machine, which reaches them over loopback, so nothing needs to be exposed.
 *
 * Unchanged: existing installs (a proxy on another host may depend on the open port) and
 * http:// or IP:port URLs, where the port itself is the address.
 * `KOVALIO_BIND_ADDR=... kovalio up` chooses explicitly.
 *
 * See FORK_PATCHES.md.
 */
export function defaultBindAddr(
  publicUrl: string | undefined,
  previousPublicUrl: string | undefined,
  requested: string | undefined = process.env.KOVALIO_BIND_ADDR,
): string | undefined {
  if (requested?.trim()) return requested.trim();
  if (!publicUrl) return undefined;
  if (previousPublicUrl?.trim()) return "0.0.0.0";
  try {
    const url = new URL(publicUrl);
    if (url.protocol === "https:" && !url.port) return "127.0.0.1"; // written to .env, so the next run keeps it
  } catch {
    // Validated where the flag is parsed; keep the upstream default here.
  }
  return "0.0.0.0";
}
