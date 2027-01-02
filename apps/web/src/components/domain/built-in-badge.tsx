import { Badge } from "@/components/ui/badge";

/** Selo do modelo pronto, criado pelo Nutrindo. */
export function BuiltInBadge({ className }: { className?: string }) {
  return (
    <Badge tone="success" className={className} title="Modelo pronto do Nutrindo">
      Nutrindo
    </Badge>
  );
}
