import { sql } from "drizzle-orm";
import {
  index,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";

/** Nutrientes complementares, por 100 g. Chave ausente = sem dado. */
export type FoodNutrients = Partial<{
  moisturePct: number;
  energyKj: number;
  cholesterolMg: number;
  ashG: number;
  calciumMg: number;
  magnesiumMg: number;
  manganeseMg: number;
  phosphorusMg: number;
  ironMg: number;
  potassiumMg: number;
  copperMg: number;
  zincMg: number;
  retinolMcg: number;
  reMcg: number;
  raeMcg: number;
  thiamineMg: number;
  riboflavinMg: number;
  pyridoxineMg: number;
  niacinMg: number;
  vitaminCMg: number;
}>;

export const userRole = pgEnum("user_role", ["nutritionist", "patient"]);
export const foodSource = pgEnum("food_source", ["taco", "nutritionist", "patient", "ai"]);
export const foodStatus = pgEnum("food_status", ["approved", "pending", "rejected"]);

/*
 * RLS ligado em todas as tabelas: sem policies, a Data API do Supabase (chave pública)
 * não enxerga nada. O acesso passa pela nossa API (tRPC), que conecta com o role
 * do banco e aplica as regras de autorização no código.
 */

/** Perfil 1:1 com auth.users do Supabase. */
export const profiles = pgTable("profiles", {
  id: uuid("id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  role: userRole("role").notNull(),
  fullName: text("full_name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
}).enableRLS();

/**
 * Alimentos. Valores nutricionais sempre por 100 g (padrão TACO).
 * Alimentos da TACO entram como source = 'taco' e status = 'approved';
 * alimentos novos entram como 'pending' até o nutri aprovar.
 */
export const foods = pgTable(
  "foods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    category: text("category"),
    source: foodSource("source").notNull(),
    status: foodStatus("status").notNull().default("pending"),
    /** Código original na TACO, quando aplicável. */
    tacoCode: text("taco_code").unique(),
    createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }),

    energyKcal: numeric("energy_kcal", { precision: 8, scale: 2, mode: "number" }),
    proteinG: numeric("protein_g", { precision: 8, scale: 2, mode: "number" }),
    carbsG: numeric("carbs_g", { precision: 8, scale: 2, mode: "number" }),
    fatG: numeric("fat_g", { precision: 8, scale: 2, mode: "number" }),
    fiberG: numeric("fiber_g", { precision: 8, scale: 2, mode: "number" }),
    sodiumMg: numeric("sodium_mg", { precision: 9, scale: 2, mode: "number" }),
    /** Demais nutrientes (minerais, vitaminas, colesterol...), por 100 g. */
    nutrients: jsonb("nutrients").$type<FoodNutrients>().notNull().default({}),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("foods_name_idx").on(sql`lower(${t.name})`)],
).enableRLS();

export type Profile = typeof profiles.$inferSelect;
export type Food = typeof foods.$inferSelect;
export type NewFood = typeof foods.$inferInsert;
