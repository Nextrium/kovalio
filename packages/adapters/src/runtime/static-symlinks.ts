/**
 * Kovalio fork: published static files may not link outside themselves.
 *
 * A site publishes its own build output and nothing else. Links inside the output are
 * fine. The cloud export path applies the same rule (infra/static-export.ts).
 *
 * See FORK_PATCHES.md.
 */
import type { CommandExecutor } from "../types";
import { sq } from "../system/local-shell";

export async function assertNoEscapingSymlinks(
  directory: string,
  executor: Pick<CommandExecutor, "exec"> | null,
): Promise<void> {
  const links = executor ? await remoteLinks(directory, executor) : await localLinks(directory);
  const { posix } = await import("node:path");
  for (const { path, target } of links) {
    const resolved = posix.resolve(posix.dirname(path), target);
    if (target.startsWith("/") || (resolved !== directory && !resolved.startsWith(`${directory}/`)))
      throw new Error(
        `The static output contains a link that leaves it: ${posix.relative(directory, path)} -> ${target}. ` +
          `Copy the file into the output directory instead.`,
      );
  }
}

type Link = { path: string; target: string };

async function localLinks(directory: string): Promise<Link[]> {
  const { readdir, readlink } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const links: Link[] = [];
  const walk = async (current: string): Promise<void> => {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isSymbolicLink()) links.push({ path, target: await readlink(path) });
      else if (entry.isDirectory()) await walk(path);
    }
  };
  await walk(directory);
  return links;
}

async function remoteLinks(
  directory: string,
  executor: Pick<CommandExecutor, "exec">,
): Promise<Link[]> {
  const output = await executor.exec(
    `find ${sq(directory)} -type l -exec sh -c 'for l do printf "%s\\t%s\\n" "$l" "$(readlink "$l")"; done' sh {} +`,
  );
  return (output ?? "")
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const tab = line.indexOf("\t");
      // A name with a tab or newline can't be read back reliably; treat it as escaping.
      return tab < 0
        ? { path: line, target: "/" }
        : { path: line.slice(0, tab), target: line.slice(tab + 1) };
    });
}
