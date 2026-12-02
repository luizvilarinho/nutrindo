import type { Metadata } from "next";
import { FoodCatalog } from "./_components/food-catalog";

export const metadata: Metadata = { title: "Alimentos" };

export default function Page() {
  return <FoodCatalog />;
}
