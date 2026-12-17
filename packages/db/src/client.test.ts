import { describe, expect, it } from "vitest";
import { sslOptions } from "./client";

describe("sslOptions", () => {
  it("banco remoto sem sslmode usa TLS", () => {
    expect(sslOptions("postgresql://u:p@aws-0-sa-east-1.pooler.supabase.com:6543/postgres")).toEqual({ ssl: "require" });
  });

  it("banco local segue sem TLS", () => {
    expect(sslOptions("postgresql://u:p@127.0.0.1:54322/postgres")).toEqual({});
    expect(sslOptions("postgresql://u:p@localhost:54322/postgres")).toEqual({});
  });

  it("sslmode explícito na URL prevalece", () => {
    expect(sslOptions("postgresql://u:p@db.example.com:5432/postgres?sslmode=verify-full")).toEqual({});
  });

  it("URL que não dá para ler usa TLS", () => {
    expect(sslOptions("não é url")).toEqual({ ssl: "require" });
  });
});
