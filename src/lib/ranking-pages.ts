// EN/FR path pairs for the ranking pages under /services/.
//
// Single source of truth for the alternate-locale link: the sitemap
// (src/pages/sitemap.xml.ts) builds its entries from these pairs, and
// getAlternatePath (src/lib/i18n/config.ts) resolves ranking-page
// alternates from them. EN and FR slugs differ, so a locale-prefix
// swap (e.g. /services/web-design-canada -> /fr/services/web-design-canada)
// points at a page that does not exist.
export const rankingPagePairs: Array<{ en: string; fr: string }> = [
  { en: "/services/web-design-canada", fr: "/fr/services/conception-site-web-canada" },
  { en: "/services/web-design-quebec", fr: "/fr/services/conception-site-web-quebec" },
  { en: "/services/website-redesign-canada", fr: "/fr/services/refonte-site-web-canada" },
  { en: "/services/launch-plan", fr: "/fr/services/forfait-lancement" },
  { en: "/services/grow-plan", fr: "/fr/services/forfait-croissance" },
  { en: "/services/scale-plan", fr: "/fr/services/forfait-echelle" },
  { en: "/services/lead-pack", fr: "/fr/services/pack-leads" },
  { en: "/services/growth-bundle", fr: "/fr/services/ensemble-croissance" },
  { en: "/services/growth-engine", fr: "/fr/services/moteur-croissance" },
  { en: "/services/local-seo-management", fr: "/fr/services/gestion-seo-local" },
  { en: "/services/review-generation-engine", fr: "/fr/services/moteur-generation-avis" },
  { en: "/services/online-booking", fr: "/fr/services/reservation-en-ligne" },
  { en: "/services/diy-blog-page", fr: "/fr/services/page-blog-bricolage" },
  { en: "/services/weekly-seo-blog", fr: "/fr/services/blogue-seo-hebdomadaire" },
  { en: "/services/ecommerce-lite", fr: "/fr/services/commerce-en-ligne-leger" },
  { en: "/services/email-marketing", fr: "/fr/services/marketing-courriel" },
  { en: "/services/monthly-growth-report", fr: "/fr/services/rapport-croissance-mensuel" },
  { en: "/services/extra-page", fr: "/fr/services/page-supplementaire" },
  { en: "/services/website-touchup", fr: "/fr/services/retouche-site-web" },
  { en: "/services/priority-support", fr: "/fr/services/soutien-prioritaire" },
  { en: "/services/advanced-admin-panel", fr: "/fr/services/panneau-admin-avance" },
  { en: "/services/quote-photo-upload", fr: "/fr/services/televersement-photo-devis" },
  { en: "/services/ai-receptionist", fr: "/fr/services/receptionniste-ia" },
  { en: "/services/online-receptionist", fr: "/fr/services/receptionniste-en-ligne" },
  { en: "/services/smart-follow-up", fr: "/fr/services/suivi-intelligent" },
  { en: "/services/ai-pack", fr: "/fr/services/pack-ia" },
  { en: "/services/ads-starter", fr: "/fr/services/demarrage-publicites" },
  { en: "/services/ads-single-channel", fr: "/fr/services/publicites-un-canal" },
  { en: "/services/ads-both-channels", fr: "/fr/services/publicites-deux-canaux" },
  { en: "/services/google-business-profile-revamp", fr: "/fr/services/refonte-profil-google" },
  { en: "/services/plumber-websites", fr: "/fr/services/site-web-plombier" },
  { en: "/services/electrician-websites", fr: "/fr/services/site-web-electricien" },
  { en: "/services/roofer-websites", fr: "/fr/services/site-web-couvreur" },
  { en: "/services/hvac-websites", fr: "/fr/services/site-web-chauffage-climatisation" },
  { en: "/services/landscaper-websites", fr: "/fr/services/site-web-paysagiste" },
  { en: "/services/renovation-contractor-websites", fr: "/fr/services/site-web-entrepreneur-renovation" },
  { en: "/services/moving-company-websites", fr: "/fr/services/site-web-demenageur" },
  { en: "/services/restaurant-websites", fr: "/fr/services/site-web-restaurant" },
];
