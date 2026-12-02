import { Badge } from "@/components/ui/badge";
import type { FoodSource } from "@nutrindo/core";

export function FoodSourceBadge({ source }: { source: FoodSource }) {
  return source === "taco" ? <Badge tone="neutral">TACO</Badge> : <Badge tone="peach">Próprio</Badge>;
}
