// @vitest-environment happy-dom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import { GitHubProvider } from "./GitHubContext";

const h = vi.hoisted(() => ({
  getUserHome: vi.fn(),
  invalidateStatus: vi.fn(),
  showToast: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  githubApi: h,
  settingsApi: { get: async () => ({}) },
  getApiErrorMessage: (error: Error) => error.message,
  GITHUB_SOURCES_CHANGED_EVENT: "kovalio:github-sources-changed",
}));
vi.mock("@/context/ToastContext", () => ({ useToast: () => ({ showToast: h.showToast }) }));
vi.mock("@/context/CloudContext", () => ({ useCloud: () => ({ connected: false }) }));
vi.mock("@/context/ModalContext", () => ({ useModal: () => ({}) }));
vi.mock("@/context/PlatformContext", () => ({
  usePlatform: () => ({ selfHosted: true, deployMode: "self-hosted" }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

let root: Root;
const load = async (status: number) => {
  h.getUserHome.mockRejectedValue(new ApiError(status, "x", { error: "x" }));
  root = createRoot(document.createElement("div"));
  await act(async () => {
    root.render(
      <GitHubProvider>
        <i />
      </GitHubProvider>,
    );
  });
  await act(async () => {
    await Promise.resolve();
  });
  expect(h.getUserHome).toHaveBeenCalled();
};

describe("GitHub data for a restricted member (Kovalio fork)", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.clearAllMocks();
  });
  afterEach(() => act(() => root.unmount()));

  it("stays quiet when the role has no GitHub access", async () => {
    await load(404);
    expect(h.showToast).not.toHaveBeenCalled();
  });

  it("still reports real failures", async () => {
    await load(500);
    expect(h.showToast).toHaveBeenCalledOnce();
  });
});
