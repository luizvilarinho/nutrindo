import { expect, it } from "vitest";
import { z } from "zod";
import { newId } from "./ids";

it("newId é um uuid v4 e não repete", () => {
  const ids = Array.from({ length: 500 }, newId);
  for (const id of ids) expect(z.uuid().safeParse(id).success).toBe(true);
  expect(ids.every((id) => id[14] === "4")).toBe(true);
  expect(new Set(ids).size).toBe(ids.length);
});
