import { z } from "zod";

export const userRoleSchema = z.enum(["nutritionist", "patient"]);
export type UserRole = z.infer<typeof userRoleSchema>;

export const foodSourceSchema = z.enum(["taco", "nutritionist", "patient", "ai"]);
export type FoodSource = z.infer<typeof foodSourceSchema>;

export const foodSearchInputSchema = z.object({
  query: z.string().trim().min(2).max(100),
  limit: z.number().int().min(1).max(50).default(20),
});
export type FoodSearchInput = z.infer<typeof foodSearchInputSchema>;
