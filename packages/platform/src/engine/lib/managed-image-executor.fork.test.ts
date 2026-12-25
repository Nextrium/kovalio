// Fork guard: a managed-image build (edge, mail) runs elevated on a non-root sudo
// login, which can't reach the docker socket otherwise. See FORK_PATCHES.md.
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  privileged: vi.fn(),
  imageExists: vi.fn(),
  buildImage: vi.fn(),
}));

vi.mock("@repo/adapters", () => ({
  privilegedExecutor: h.privileged,
  imageExistsLocally: h.imageExists,
  buildImage: h.buildImage,
}));
vi.mock("./edge-image", () => ({
  edgeBuildSpec: () => ({ context: "/src", dockerfile: "apps/edge/Dockerfile" }),
}));
vi.mock("./mail-image", () => ({ mailBuildSpec: () => undefined }));

import { deliverManagedImage } from "./deliver-managed-image";

const login = { name: "login" } as any;
const elevated = { name: "sudo" } as any;
const onLog = () => {};

describe("deliverManagedImage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.imageExists.mockResolvedValue(true);
  });

  it("probes and builds through the elevated executor on a non-root sudo login", async () => {
    h.privileged.mockResolvedValue({
      supported: true,
      value: { executor: elevated, elevation: "sudo" },
    });
    await deliverManagedImage({
      kind: "edge",
      image: "ghcr.io/nextrium/kovalio-edge:dev",
      targetExecutor: login,
      onLog,
    });
    expect(h.privileged).toHaveBeenCalledWith(login, expect.any(String), {
      onRefusedHost: "proceed",
    });
    expect(h.imageExists).toHaveBeenCalledWith(elevated, "ghcr.io/nextrium/kovalio-edge:dev");
  });

  it("keeps the login executor when there is no route to root", async () => {
    h.privileged.mockResolvedValue({ supported: false, reason: "needs root" });
    await deliverManagedImage({
      kind: "edge",
      image: "ghcr.io/nextrium/kovalio-edge:dev",
      targetExecutor: login,
      onLog,
    });
    expect(h.imageExists).toHaveBeenCalledWith(login, "ghcr.io/nextrium/kovalio-edge:dev");
  });

  it("does not probe privileges when there is nothing to build (production)", async () => {
    await deliverManagedImage({
      kind: "mail",
      image: "ghcr.io/nextrium/kovalio-mail:1.0.0",
      targetExecutor: login,
      onLog,
    });
    expect(h.privileged).not.toHaveBeenCalled();
  });
});
