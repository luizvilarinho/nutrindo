import { describe, expect, it } from "vitest";
import { otpCodeSchema } from "./schemas";

describe("otpCodeSchema", () => {
  it("aceita o código de 8 dígitos da nuvem e o de 6 do local, guardando só os dígitos", () => {
    expect(otpCodeSchema.parse("88032322")).toBe("88032322");
    expect(otpCodeSchema.parse(" 8803 2322 ")).toBe("88032322");
    expect(otpCodeSchema.parse("123456")).toBe("123456");
  });

  it("recusa código curto, longo ou vazio", () => {
    expect(otpCodeSchema.safeParse("12345").success).toBe(false);
    expect(otpCodeSchema.safeParse("12345678901").success).toBe(false);
    expect(otpCodeSchema.safeParse("").success).toBe(false);
  });
});
