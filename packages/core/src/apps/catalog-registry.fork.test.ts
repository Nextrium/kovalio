import { describe, expect, it } from "vitest";
import catalog from "./catalog.json";

const app = (id: string) =>
  (
    catalog as {
      apps: Array<{ id: string; available?: boolean; services?: Array<{ image?: string }> }>;
    }
  ).apps.find((entry) => entry.id === id)!;

describe("catalog images that left their registry (Kovalio fork)", () => {
  it("pulls Convex from its current home", () => {
    const images = app("convex").services!.map((service) => service.image);
    expect(images.length).toBeGreaterThan(0);
    for (const image of images) expect(image).toMatch(/^ghcr\.io\/convex\/convex-/);
  });

  it("does not offer Mindwire while its images are private", () => {
    expect(app("mindwire").available).toBe(false);
  });
});
