import Image, { type StaticImageData } from "next/image";
import { cn } from "@/lib/cn";

type ScreenProps = {
  src: StaticImageData;
  alt: string;
  sizes: string;
  className?: string;
};

const FRAME = "h-auto w-full rounded-md border border-border bg-surface shadow-lg";

/** Tela real do app (dados fictícios) numa moldura simples, com borda e sombra. */
export function Screen({ src, alt, sizes, className }: ScreenProps) {
  return <Image src={src} alt={alt} sizes={sizes} className={cn(FRAME, className)} />;
}

/**
 * Tela com uma captura própria para o celular, onde a do computador ficaria ilegível. As duas ficam com o
 * carregamento padrão (`lazy`): só assim o navegador baixa apenas a que aparece.
 */
export function ResponsiveScreen({
  phoneSrc,
  src,
  alt,
  sizes,
  className,
  highPriority = false,
}: ScreenProps & { phoneSrc: StaticImageData; highPriority?: boolean }) {
  const fetchPriority = highPriority ? "high" : undefined;
  return (
    <>
      <Image src={phoneSrc} alt={alt} sizes="100vw" fetchPriority={fetchPriority} className={cn(FRAME, className, "sm:hidden")} />
      <Image src={src} alt={alt} sizes={sizes} fetchPriority={fetchPriority} className={cn(FRAME, className, "hidden sm:block")} />
    </>
  );
}

/** Tela do paciente numa moldura de celular. */
export function PhoneScreen({ src, alt, sizes, className }: ScreenProps) {
  return (
    <div className={cn("overflow-hidden rounded-[28px] border-[6px] border-neutral-800 bg-surface shadow-lg", className)}>
      <Image src={src} alt={alt} sizes={sizes} className="h-auto w-full" />
    </div>
  );
}
