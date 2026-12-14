// Kept independent of catalog data so the hero client only needs the route.
export function demoPath(id: string, locale: "en" | "fr"): string {
  return `${locale === "fr" ? "/fr" : ""}/demos/${id}`;
}
