import { AREA_PREFIXES } from "@nutrindo/core";
import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

// Áreas logadas, fluxos de acesso e API ficam fora da busca. As áreas já pedem login; isto só evita
// que o Google tente rastreá-las. "/p/" com barra, para não bloquear "/privacidade".
const PRIVATE_PATHS = [
  ...AREA_PREFIXES.nutritionist,
  "/p/",
  "/convite/",
  "/pagar/",
  "/continuar",
  "/boas-vindas",
  "/recuperar-acesso/nova-senha",
  "/auth/",
  "/api/",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
    sitemap: new URL("/sitemap.xml", siteUrl()).toString(),
  };
}
