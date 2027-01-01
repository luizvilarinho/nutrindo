import { encode } from "uqr";
import { cn } from "@/lib/cn";

/** QR Code em SVG. Preto e branco fixos (fora dos tokens de cor): é o que os leitores dos bancos leem melhor. */
export function QrCode({ value, label, className }: { value: string; label: string; className?: string }) {
  // A matriz já vem com a margem branca de 4 módulos.
  const { data, size } = encode(value, { ecc: "M", border: 4 });
  const path = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label={label} className={cn("aspect-square", className)}>
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
