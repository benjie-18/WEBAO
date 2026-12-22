/**
 * Words for the instant preview (/free-preview → /preview-frame).
 *
 * The preview carries a real business's name, so nothing here may state a
 * fact the visitor did not type: no years in business, ratings, reviews,
 * licences, hours, prices or response times. Those appear as marked empty
 * slots instead. Trade ids match src/lib/trades.ts, plus "other".
 */
import type { Locale } from "./i18n/config";

export interface PreviewCopy {
  trade: string;
  headline: string;
  sub: string;
  services: [string, string][];
  /** Main button, where "Get a quote" makes no sense. */
  ask?: string;
}
export interface PreviewTrade {
  id: string;
  /** Files in public/preview (Unsplash licence): hero, then secondary. */
  photos: [string, string];
  color: string;
  copy: Record<Locale, PreviewCopy>;
}

export const previewTrades: PreviewTrade[] = [
  { id: "plumbers", photos: ["plumbers3", "plumbers1"], color: "#b4322a", copy: {
    en: { trade: "Plumber", headline: "Burst pipe? Call us.", sub: "Leaks, drains and water heaters. For anything that can wait, send us a photo and we'll get back to you with a price.", services: [["Emergency plumbing", "Water where it shouldn't be. Call first, clean up after."], ["Drain cleaning", "Slow sinks, blocked toilets and main lines."], ["Water heaters", "Repair, replacement and removal of the old tank."], ["Bathrooms", "New fixtures and rough-ins, done to code."]] },
    fr: { trade: "Plombier", headline: "Tuyau percé ? Appelez-nous.", sub: "Fuites, drains et chauffe-eau. Si ça peut attendre, envoyez une photo et on vous revient avec un prix.", services: [["Plomberie d'urgence", "De l'eau au mauvais endroit ? Appelez d'abord."], ["Débouchage", "Éviers lents, toilettes bloquées et conduites principales."], ["Chauffe-eau", "Réparation, remplacement et retrait de l'ancien réservoir."], ["Salles de bain", "Nouveaux appareils et plomberie brute, selon le code."]] } } },
  { id: "electricians", photos: ["electricians2", "renovation3"], color: "#f2b705", copy: {
    en: { trade: "Electrician", headline: "Power you can count on.", sub: "Panels, chargers, lighting and repairs. Tell us what's going on and we'll tell you the next step.", services: [["Panel upgrades", "More capacity for the way you live now."], ["EV chargers", "Capacity check, dedicated circuit, clean install."], ["Troubleshooting", "Tripping breakers, dead outlets, flickering lights."], ["Lighting", "Inside, outside and everything on a dimmer."]] },
    fr: { trade: "Électricien", headline: "Du courant fiable, partout.", sub: "Panneaux, bornes, éclairage et réparations. Dites-nous ce qui se passe et on vous dit la prochaine étape.", services: [["Panneaux électriques", "Plus de capacité pour vos besoins d'aujourd'hui."], ["Bornes de recharge", "Vérification du panneau, circuit dédié, installation propre."], ["Dépannage", "Disjoncteurs qui sautent, prises mortes, lumières qui vacillent."], ["Éclairage", "Dedans, dehors et sur gradateur."]] } } },
  { id: "roofers", photos: ["roofers3", "roofers2"], color: "#1f4e79", copy: {
    en: { trade: "Roofer", headline: "A roof you can stop thinking about.", sub: "New roofs, repairs and leaks. Send a few photos and we'll arrange a time to come and look.", services: [["Asphalt shingles", "Full replacement, down to the deck."], ["Flat roofs", "Membranes for plexes, garages and extensions."], ["Leak repair", "Find the source, fix it, show you the photos."], ["Snow and ice", "Clearing before the weight becomes a problem."]] },
    fr: { trade: "Couvreur", headline: "Un toit qui se fait oublier.", sub: "Toitures neuves, réparations et fuites. Envoyez quelques photos et on convient d'un moment pour passer.", services: [["Bardeaux d'asphalte", "Remplacement complet, jusqu'au pontage."], ["Toits plats", "Membranes pour plex, garages et agrandissements."], ["Réparation de fuites", "Trouver la source, la réparer, vous montrer les photos."], ["Neige et glace", "Déneiger avant que le poids devienne un problème."]] } } },
  { id: "hvac", photos: ["renovation3", "roofers2"], color: "#0b7a75", copy: {
    en: { trade: "Heating and cooling", headline: "Warm in January. Cool in July.", sub: "Breakdowns, new systems and yearly tune-ups. Tell us about your home and we'll explain the options.", services: [["Heat pumps", "The right size for your home, explained simply."], ["Furnace repair", "No heat? Call, and we'll take it from there."], ["Air conditioning", "Central or ductless, installed neatly."], ["Maintenance", "A yearly check before the season starts."]] },
    fr: { trade: "Chauffage et climatisation", headline: "Au chaud en janvier. Au frais en juillet.", sub: "Pannes, nouveaux systèmes et entretien annuel. Parlez-nous de votre maison et on vous explique les options.", services: [["Thermopompes", "La bonne taille pour votre maison, expliquée simplement."], ["Fournaises", "Plus de chauffage ? Appelez, on s'en occupe."], ["Climatisation", "Centrale ou murale, installée proprement."], ["Entretien", "Une vérification avant chaque saison."]] } } },
  { id: "landscapers", photos: ["landscapers2", "landscapers1"], color: "#2f6b3a", copy: {
    en: { trade: "Landscaper", headline: "A yard you'll want to use.", sub: "Design, stonework and care through the seasons. Show us your yard and tell us what you'd like to do in it.", services: [["Landscape design", "A plan you can see before anyone digs."], ["Patios and pavers", "Flat, drained and built to last a winter."], ["Garden care", "Mowing, pruning and seasonal clean-ups."], ["Snow removal", "The same crew, all year round."]] },
    fr: { trade: "Paysagiste", headline: "Une cour où vous aurez envie d'être.", sub: "Conception, pavé et entretien au fil des saisons. Montrez-nous votre cour et dites-nous ce que vous voulez y faire.", services: [["Aménagement", "Un plan à voir avant le premier coup de pelle."], ["Pavé et terrasses", "De niveau, bien drainés, prêts pour l'hiver."], ["Entretien", "Tonte, taille et ménage de saison."], ["Déneigement", "La même équipe, toute l'année."]] } } },
  { id: "renovation", photos: ["renovation1", "plumbers3"], color: "#a4552a", copy: {
    en: { trade: "Renovation contractor", headline: "Your home, finished properly.", sub: "Kitchens, bathrooms, basements and additions. Tell us the room, the timing and the budget, and we'll take it from there.", services: [["Kitchens", "Layout, cabinets and every trade in between."], ["Bathrooms", "From the pipes to the last tile."], ["Basements", "Dry, warm and worth going down to."], ["Additions", "More room, matched to the house you have."]] },
    fr: { trade: "Entrepreneur en rénovation", headline: "Votre maison, bien finie.", sub: "Cuisines, salles de bain, sous-sols et agrandissements. Dites-nous la pièce, le moment et le budget, et on part de là.", services: [["Cuisines", "Le plan, les armoires et tous les métiers entre les deux."], ["Salles de bain", "Des tuyaux jusqu'à la dernière tuile."], ["Sous-sols", "Secs, chauds et agréables."], ["Agrandissements", "Plus d'espace, assorti à votre maison."]] } } },
  { id: "movers", photos: ["roofers3", "renovation3"], color: "#d9541e", copy: {
    en: { trade: "Moving company", headline: "Moving day, handled.", sub: "Give us the date, both addresses and the size of your place. We'll come back with a clear price.", services: [["Home moves", "Apartments, condos and houses."], ["Office moves", "Planned around your working hours."], ["Long distance", "One crew and one truck, start to finish."], ["Packing", "Boxes, wrapping and the fragile things."]] },
    fr: { trade: "Déménageur", headline: "Votre déménagement, bien organisé.", sub: "Donnez-nous la date, les deux adresses et la taille du logement. On vous revient avec un prix clair.", services: [["Résidentiel", "Appartements, condos et maisons."], ["Bureaux", "Planifié autour de vos heures de travail."], ["Longue distance", "Une équipe et un camion, du début à la fin."], ["Emballage", "Boîtes, protection et objets fragiles."]] } } },
  { id: "restaurants", photos: ["restaurants1", "restaurants2"], color: "#7a1f2b", copy: {
    en: { trade: "Restaurant", ask: "Book a table", headline: "Come hungry.", sub: "See the menu, check the hours and book a table, all from your phone.", services: [["Menu", "Easy to read on a phone. No PDF."], ["Reservations", "Linked to the system you already use."], ["Private events", "Birthdays, teams and long tables."], ["Takeout", "Order ahead and skip the wait."]] },
    fr: { trade: "Restaurant", ask: "Réserver une table", headline: "Arrivez affamé.", sub: "Voyez le menu, vérifiez les heures et réservez une table, le tout sur votre téléphone.", services: [["Menu", "Facile à lire sur un téléphone. Pas de PDF."], ["Réservations", "Reliées au système que vous utilisez déjà."], ["Événements privés", "Anniversaires, équipes et grandes tablées."], ["Pour emporter", "Commandez d'avance, sans attendre."]] } } },
  { id: "other", photos: ["renovation3", "roofers2"], color: "#1d3fbb", copy: {
    en: { trade: "Local business", headline: "Good work, close to home.", sub: "Tell us what you need and we'll get back to you with a clear answer.", services: [["Your main service", "What most customers call you for."], ["Your second service", "The one you'd like to do more of."], ["Something seasonal", "What changes through the year."], ["Quotes", "A short form that asks the right questions."]] },
    fr: { trade: "Entreprise locale", headline: "Du bon travail, près de chez vous.", sub: "Dites-nous ce qu'il vous faut et on vous revient avec une réponse claire.", services: [["Votre service principal", "Ce pour quoi on vous appelle le plus."], ["Votre deuxième service", "Celui que vous aimeriez faire plus souvent."], ["Un service saisonnier", "Ce qui change au fil de l'année."], ["Soumissions", "Un court formulaire qui pose les bonnes questions."]] } } },
];

/** Demo → trade, so "Build my site like this" opens the right preview. */
export const demoTrade: Record<string, string> = {
  leduc: "plumbers", debit: "plumbers", "bec-fin": "plumbers",
  nora: "electricians", voltige: "electricians", lueur: "electricians",
  "toit-fils": "roofers", zenith: "roofers", "toitures-tempete": "roofers",
  "21-degres": "hvac", "extreme-climat": "hvac", "confort-76": "hvac",
  boise: "landscapers", "chantier-brut": "renovation", "maison-dore": "renovation", "finition-r": "renovation",
  boreal: "movers", "rive-nord": "movers", mira: "restaurants", kanso: "restaurants",
};
