import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

const source = readFileSync(new URL("./nohup.ts", import.meta.url), "utf8");

it("signals a process group with syntax dash accepts (Kovalio fork)", () => {
  expect(source).toContain("`kill -s ${name} -- ${targets");
  expect(source).not.toContain("`kill -${name} --");
});

it.skipIf(!existsSync("/usr/bin/dash"))("stops a whole group through dash", async () => {
  const child = spawn("sleep", ["60"], { detached: true, stdio: "ignore" });
  const exited = new Promise<string | null>((resolve) =>
    child.once("exit", (_code, signal) => resolve(signal)),
  );
  execFileSync("/usr/bin/dash", ["-c", `kill -s TERM -- -${child.pid}`]);
  expect(await exited).toBe("SIGTERM");
});
