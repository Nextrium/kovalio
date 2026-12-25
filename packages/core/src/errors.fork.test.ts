import { describe, expect, it } from "vitest";
import { NotFoundError } from "./errors";

describe("NotFoundError (Kovalio fork)", () => {
  it("explains a whole area the role cannot open, with the same status and code", () => {
    const error = new NotFoundError("backup_destination", "*");
    expect(error.message).toBe("Your role has no backup destination access in this workspace");
    expect(error).toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
  });
  it("leaves ordinary lookups alone", () => {
    expect(new NotFoundError("Project", "p1").message).toBe("Project 'p1' not found");
  });
});
