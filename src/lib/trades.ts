/**
 * Trade landing pages: one page per trade and language, in place of the
 * near-duplicate city and "best/cheapest" pages merged on 2026-12-22.
 * Each entry only says things specific to that trade; what every plan
 * includes is added once by TradePage.astro. No result is promised here.
 */
import type { Locale } from "./i18n/config";

interface TradeCopy {
  name: string;
  title: string;
  description: string;
  heading: string;
  intro: string;
  need: string;
  must: string[];
  pages: string[];
  photos: string;
  faqs: { q: string; a: string }[];
}
export interface Trade {
  id: string;
  slug: Record<Locale, string>;
  /** Catalog demos shown on the page, all from this trade. */
  demos: string[];
  copy: Record<Locale, TradeCopy>;
}

export const trades: Trade[] = [
  {
    id: "plumbers",
    slug: { en: "plumber-websites", fr: "site-web-plombier" },
    demos: ["leduc", "debit", "bec-fin"],
    copy: {
      en: {
        name: "Plumbers",
        title: "Websites for Plumbers in Canada | WEBAO",
        description: "Custom plumber websites from C$89.99/mo: tap-to-call for emergencies, a page per service, and a quote form. See 2 free designs first.",
        heading: "Websites for plumbers",
        intro: "Someone with water on the floor doesn't read. They look for a phone number, check that you cover their area, and call. We build plumbing sites around that call, then give planned jobs like water heaters and bathrooms their own path to a quote.",
        need: "Emergency number first, everything else second.",
        must: ["A phone number you can tap from any screen, with your emergency hours beside it", "A separate path for jobs that can wait, with a short quote form", "The towns you serve, named on the page", "Your licence number and insurance where customers look for them", "Starting prices for common jobs, if you want to show them"],
        pages: ["Emergency plumbing", "Drain cleaning", "Water heaters", "Leak detection and repair", "Bathroom rough-ins"],
        photos: "Your van, your crew, a finished water heater install, and one tidy mechanical room. Phone photos are fine.",
        faqs: [
          { q: "Can the site handle emergency and regular calls differently?", a: "Yes. The emergency number stays visible at the top, and planned work goes to a quote form. On Grow and Scale, customers can attach photos of the problem." },
          { q: "Should I put prices on my plumbing site?", a: "It's your call. Showing a starting price for drains or water heaters filters out callers who aren't a fit. We can also leave prices out." },
        ],
      },
      fr: {
        name: "Plombiers",
        title: "Sites web pour plombiers au Québec et au Canada | WEBAO",
        description: "Sites web sur mesure pour plombiers dès 89,99 $/mois : appel en un toucher pour les urgences, une page par service et un formulaire de soumission. 2 maquettes gratuites.",
        heading: "Sites web pour plombiers",
        intro: "Quelqu'un qui a de l'eau sur le plancher ne lit pas. Il cherche un numéro, vérifie que vous desservez son secteur et appelle. On conçoit les sites de plomberie autour de cet appel, puis on donne aux travaux planifiés, comme les chauffe-eau et les salles de bain, leur propre chemin vers une soumission.",
        need: "Le numéro d'urgence d'abord, le reste ensuite.",
        must: ["Un numéro à toucher sur chaque écran, avec vos heures d'urgence à côté", "Un chemin séparé pour les travaux qui peuvent attendre, avec un court formulaire", "Les villes que vous desservez, nommées sur la page", "Votre numéro de licence et vos assurances, là où les clients les cherchent", "Des prix de départ pour les travaux courants, si vous voulez les afficher"],
        pages: ["Plomberie d'urgence", "Débouchage de drains", "Chauffe-eau", "Détection et réparation de fuites", "Plomberie de salle de bain"],
        photos: "Votre camion, votre équipe, un chauffe-eau installé et une salle mécanique bien rangée. Des photos de téléphone suffisent.",
        faqs: [
          { q: "Le site peut-il séparer les urgences des appels réguliers ?", a: "Oui. Le numéro d'urgence reste visible en haut et les travaux planifiés passent par un formulaire. Sur Grow et Scale, les clients peuvent joindre des photos du problème." },
          { q: "Dois-je afficher mes prix ?", a: "C'est vous qui décidez. Un prix de départ pour un débouchage ou un chauffe-eau écarte les appels qui ne vous conviennent pas. On peut aussi ne rien afficher." },
        ],
      },
    },
  },
  {
    id: "electricians",
    slug: { en: "electrician-websites", fr: "site-web-electricien" },
    demos: ["nora", "voltige", "lueur"],
    copy: {
      en: {
        name: "Electricians",
        title: "Websites for Electricians in Canada | WEBAO",
        description: "Custom electrician websites from C$89.99/mo: panel upgrades, EV chargers and emergency calls, each with a clear next step. See 2 free designs first.",
        heading: "Websites for electricians",
        intro: "Panel upgrades, EV chargers, a breaker that keeps tripping: customers arrive with one job in mind. We give each of your main jobs its own page, so people see right away that you do exactly what they need.",
        need: "One clear page for each job you want more of.",
        must: ["Your licence number visible on every page", "Separate sections for homes and businesses if you serve both", "A quote form that asks for the panel, the address and photos", "A short explanation of permits and inspections, in plain words", "Tap-to-call for urgent problems"],
        pages: ["Panel upgrades", "EV charger installation", "Electrical troubleshooting", "Lighting", "Commercial electrical work"],
        photos: "A clean panel, a finished EV charger, your crew in gear, and your truck.",
        faqs: [
          { q: "Can I promote EV charger installs?", a: "Yes. We can build a page just for them, with the questions people ask before booking: panel capacity, permits, timing and price range." },
          { q: "I do residential and commercial work. Do I need two sites?", a: "No. One site can hold both, with a separate page and form for each." },
        ],
      },
      fr: {
        name: "Électriciens",
        title: "Sites web pour électriciens au Québec et au Canada | WEBAO",
        description: "Sites web sur mesure pour électriciens dès 89,99 $/mois : panneaux, bornes de recharge et urgences, chacun avec une prochaine étape claire. 2 maquettes gratuites.",
        heading: "Sites web pour électriciens",
        intro: "Changement de panneau, borne de recharge, disjoncteur qui saute : les clients arrivent avec un travail précis en tête. On donne à chacun de vos principaux travaux sa propre page, pour qu'ils voient tout de suite que vous faites exactement ce qu'il leur faut.",
        need: "Une page claire pour chaque travail que vous voulez faire plus souvent.",
        must: ["Votre numéro de licence visible sur chaque page", "Des sections séparées pour le résidentiel et le commercial, si vous faites les deux", "Un formulaire qui demande le panneau, l'adresse et des photos", "Une courte explication des permis et des inspections, en mots simples", "L'appel en un toucher pour les problèmes urgents"],
        pages: ["Changement de panneau électrique", "Installation de borne de recharge", "Dépannage électrique", "Éclairage", "Électricité commerciale"],
        photos: "Un panneau bien fait, une borne installée, votre équipe équipée et votre camion.",
        faqs: [
          { q: "Puis-je mettre de l'avant les bornes de recharge ?", a: "Oui. On peut leur consacrer une page, avec les questions que les gens posent avant de réserver : capacité du panneau, permis, délais et ordre de prix." },
          { q: "Je fais du résidentiel et du commercial. Me faut-il deux sites ?", a: "Non. Un seul site peut présenter les deux, avec une page et un formulaire pour chacun." },
        ],
      },
    },
  },
  {
    id: "roofers",
    slug: { en: "roofer-websites", fr: "site-web-couvreur" },
    demos: ["toit-fils", "zenith", "toitures-tempete"],
    copy: {
      en: {
        name: "Roofers",
        title: "Websites for Roofers in Canada | WEBAO",
        description: "Custom roofing websites from C$89.99/mo: before-and-after photos, material choices and a photo quote form. See 2 free designs first.",
        heading: "Websites for roofers",
        intro: "A new roof is a big cheque, so people compare. They look at past jobs, read about the warranty and ask two or three companies for a price. We build roofing sites that answer those questions before the first call.",
        need: "Proof of past work, and an easy way to ask for a price.",
        must: ["A gallery of finished roofs, sorted by material", "Your warranty in plain words: what is covered and for how long", "A quote form that accepts photos of the damage", "A storm and leak section with a number to tap", "Licence and insurance details in one place"],
        pages: ["Asphalt shingle roofs", "Flat roofs and membranes", "Metal roofs", "Leak repair", "Snow and ice removal"],
        photos: "The same roof before and after, a few drone or ladder shots, and your crew wearing safety gear.",
        faqs: [
          { q: "Can customers send photos of their roof?", a: "Yes. The quote form takes up to 5 photos per request. It's included in Grow and Scale, and a C$9.99/mo add-on on Launch." },
          { q: "My work is seasonal. Can the site change with it?", a: "Yes. Content updates are included every month, so the first screen can move from snow removal to re-roofing when the season turns." },
        ],
      },
      fr: {
        name: "Couvreurs",
        title: "Sites web pour couvreurs au Québec et au Canada | WEBAO",
        description: "Sites web sur mesure pour couvreurs dès 89,99 $/mois : photos avant-après, choix de matériaux et formulaire avec photos. 2 maquettes gratuites.",
        heading: "Sites web pour couvreurs",
        intro: "Une toiture neuve coûte cher, alors les gens comparent. Ils regardent vos travaux, lisent la garantie et demandent un prix à deux ou trois entreprises. On conçoit des sites de couvreurs qui répondent à ces questions avant le premier appel.",
        need: "Des preuves de vos travaux, et une façon simple de demander un prix.",
        must: ["Une galerie de toitures terminées, classées par matériau", "Votre garantie en mots simples : ce qui est couvert et pour combien de temps", "Un formulaire qui accepte des photos des dommages", "Une section tempête et fuites avec un numéro à toucher", "Vos licences et assurances au même endroit"],
        pages: ["Toitures en bardeaux d'asphalte", "Toits plats et membranes", "Toitures en métal", "Réparation de fuites", "Déneigement de toiture"],
        photos: "Le même toit avant et après, quelques photos de drone ou d'échelle, et votre équipe avec son équipement de sécurité.",
        faqs: [
          { q: "Les clients peuvent-ils envoyer des photos de leur toit ?", a: "Oui. Le formulaire accepte jusqu'à 5 photos par demande. C'est inclus dans Grow et Scale, et offert en option à 9,99 $/mois sur Launch." },
          { q: "Mon travail est saisonnier. Le site peut-il suivre ?", a: "Oui. Des mises à jour sont incluses chaque mois : le premier écran peut passer du déneigement à la réfection quand la saison change." },
        ],
      },
    },
  },
  {
    id: "hvac",
    slug: { en: "hvac-websites", fr: "site-web-chauffage-climatisation" },
    demos: ["21-degres", "extreme-climat", "confort-76"],
    copy: {
      en: {
        name: "Heating and cooling",
        title: "Websites for HVAC Companies in Canada | WEBAO",
        description: "Custom HVAC websites from C$89.99/mo: no-heat calls, heat pump quotes and maintenance booking. See 2 free designs first.",
        heading: "Websites for heating and cooling companies",
        intro: "In January people want heat tonight. In May they're pricing a heat pump. A heating and cooling site has to serve both, so we build one path for breakdowns and another for planned installs and tune-ups.",
        need: "Breakdowns get a phone number. Installs get a quote form.",
        must: ["A no-heat and no-cooling number at the top of every page", "Heat pump and furnace pages that explain the choices simply", "A quote form that asks about the home, not the model number", "Maintenance plans with a clear way to sign up", "A first screen that changes with the season"],
        pages: ["Heat pumps", "Furnace repair", "Air conditioning", "Maintenance plans", "Air exchangers"],
        photos: "An outdoor unit installed neatly, a technician at work, your vans, and a finished ductless head.",
        faqs: [
          { q: "Can customers book a tune-up online?", a: "Yes. Online booking is included in Scale and is a C$49.99/mo add-on on Launch and Grow." },
          { q: "Can you list rebates?", a: "Yes, with a link to the official program page. Rebates change often, so we send people to the source instead of quoting amounts that go stale." },
        ],
      },
      fr: {
        name: "Chauffage et climatisation",
        title: "Sites web pour chauffage et climatisation | WEBAO",
        description: "Sites web sur mesure en chauffage et climatisation dès 89,99 $/mois : pannes, soumissions de thermopompe et entretien. 2 maquettes gratuites.",
        heading: "Sites web pour entreprises de chauffage et climatisation",
        intro: "En janvier, les gens veulent du chauffage ce soir. En mai, ils magasinent une thermopompe. Votre site doit servir les deux : on prévoit donc un chemin pour les pannes et un autre pour les installations et l'entretien.",
        need: "Un numéro pour les pannes, un formulaire pour les installations.",
        must: ["Un numéro pour les pannes en haut de chaque page", "Des pages sur les thermopompes et les fournaises qui expliquent les choix simplement", "Un formulaire qui parle de la maison, pas du numéro de modèle", "Des plans d'entretien avec une inscription claire", "Un premier écran qui change avec la saison"],
        pages: ["Thermopompes", "Réparation de fournaise", "Climatisation", "Plans d'entretien", "Échangeurs d'air"],
        photos: "Une unité extérieure bien installée, un technicien au travail, vos camions et une unité murale terminée.",
        faqs: [
          { q: "Les clients peuvent-ils réserver un entretien en ligne ?", a: "Oui. La réservation en ligne est incluse dans Scale et offerte en option à 49,99 $/mois sur Launch et Grow." },
          { q: "Pouvez-vous afficher les subventions ?", a: "Oui, avec un lien vers la page officielle du programme. Les montants changent souvent, alors on dirige les gens vers la source plutôt que d'afficher des chiffres vite périmés." },
        ],
      },
    },
  },
  {
    id: "landscapers",
    slug: { en: "landscaper-websites", fr: "site-web-paysagiste" },
    demos: ["boise"],
    copy: {
      en: {
        name: "Landscapers",
        title: "Websites for Landscapers in Canada | WEBAO",
        description: "Custom landscaping websites from C$89.99/mo: project galleries, seasonal services and simple quote requests. See 2 free designs first.",
        heading: "Websites for landscapers",
        intro: "People choose a landscaper with their eyes. They want to see a yard like theirs, then find out whether you take on jobs their size. We put your best projects first and make the next step obvious.",
        need: "Big photos, then a form that sorts the jobs you want.",
        must: ["Project pages with a few strong photos instead of a wall of thumbnails", "Clear split between design, construction and maintenance", "A quote form that asks for yard size, town and rough budget", "Your service area, so you don't drive an hour for a small job", "Snow removal in winter, if you offer it"],
        pages: ["Landscape design", "Patios and pavers", "Lawn and garden care", "Retaining walls", "Snow removal"],
        photos: "Three finished yards in daylight, one before-and-after pair, and a detail shot of your stonework or planting.",
        faqs: [
          { q: "Can the form filter out jobs that are too small?", a: "Yes. A budget range and a project type on the form tell you what a request is worth before you call back." },
          { q: "Can I add new projects during the season?", a: "Yes. Send us the photos and we add them as part of your monthly content updates." },
        ],
      },
      fr: {
        name: "Paysagistes",
        title: "Sites web pour paysagistes au Québec et au Canada | WEBAO",
        description: "Sites web sur mesure pour paysagistes dès 89,99 $/mois : galeries de projets, services saisonniers et demandes de soumission. 2 maquettes gratuites.",
        heading: "Sites web pour paysagistes",
        intro: "On choisit un paysagiste avec les yeux. Les gens veulent voir une cour comme la leur, puis savoir si vous prenez des projets de cette taille. On met vos plus beaux projets en premier et on rend la prochaine étape évidente.",
        need: "De grandes photos, puis un formulaire qui trie les projets que vous voulez.",
        must: ["Des pages de projets avec quelques photos fortes plutôt qu'un mur de vignettes", "Une séparation claire entre la conception, la construction et l'entretien", "Un formulaire qui demande la taille du terrain, la ville et un budget approximatif", "Votre secteur, pour éviter une heure de route pour un petit contrat", "Le déneigement en hiver, si vous l'offrez"],
        pages: ["Aménagement paysager", "Pavé uni et terrasses", "Entretien de pelouse et de jardin", "Murets", "Déneigement"],
        photos: "Trois cours terminées en plein jour, un avant-après et un détail de votre maçonnerie ou de vos plantations.",
        faqs: [
          { q: "Le formulaire peut-il écarter les trop petits contrats ?", a: "Oui. Une fourchette de budget et un type de projet vous disent ce que vaut une demande avant de rappeler." },
          { q: "Puis-je ajouter des projets pendant la saison ?", a: "Oui. Envoyez-nous les photos et on les ajoute dans vos mises à jour mensuelles." },
        ],
      },
    },
  },
  {
    id: "renovation",
    slug: { en: "renovation-contractor-websites", fr: "site-web-entrepreneur-renovation" },
    demos: ["chantier-brut", "maison-dore", "finition-r"],
    copy: {
      en: {
        name: "Renovation contractors",
        title: "Websites for Renovation Contractors in Canada | WEBAO",
        description: "Custom websites for renovation and general contractors from C$89.99/mo: project stories, your process and qualified quote requests. See 2 free designs first.",
        heading: "Websites for renovation contractors",
        intro: "Letting a contractor into your home for two months takes trust. Before they call, people want to know who you are, how you work and what happens when something changes. We build contractor sites that answer that plainly.",
        need: "Show how you work, not only how it turned out.",
        must: ["Project pages with the scope, the timeline and the finished photos", "Your process, step by step, from first visit to final walkthrough", "Licence, insurance and warranty details", "A form that asks for the room, the timing and the budget range", "The people behind the company, with names and photos"],
        pages: ["Kitchens", "Bathrooms", "Basements", "Home additions", "Our process"],
        photos: "One full project from demolition to finish tells more than ten kitchens. Add a photo of you on site.",
        faqs: [
          { q: "I don't have many finished photos. Is that a problem?", a: "No. We can start with your process, your team and one well-told project, then add more as you finish them." },
          { q: "Can the site cut down on calls that go nowhere?", a: "It helps. Asking for a budget range and a start date up front tells both sides early whether it's a fit." },
        ],
      },
      fr: {
        name: "Entrepreneurs en rénovation",
        title: "Sites web pour entrepreneurs en rénovation | WEBAO",
        description: "Sites web sur mesure pour entrepreneurs généraux et en rénovation dès 89,99 $/mois : projets, méthode de travail et demandes qualifiées. 2 maquettes gratuites.",
        heading: "Sites web pour entrepreneurs en rénovation",
        intro: "Laisser entrer un entrepreneur chez soi pendant deux mois, ça demande de la confiance. Avant d'appeler, les gens veulent savoir qui vous êtes, comment vous travaillez et ce qui arrive quand un plan change. On conçoit des sites qui y répondent clairement.",
        need: "Montrez comment vous travaillez, pas seulement le résultat.",
        must: ["Des pages de projets avec l'ampleur, l'échéancier et les photos finales", "Votre méthode, étape par étape, de la première visite à la dernière inspection", "Vos licences, assurances et garanties", "Un formulaire qui demande la pièce, le moment et une fourchette de budget", "Les gens derrière l'entreprise, avec noms et photos"],
        pages: ["Cuisines", "Salles de bain", "Sous-sols", "Agrandissements", "Notre méthode"],
        photos: "Un projet complet, de la démolition à la finition, en dit plus que dix cuisines. Ajoutez une photo de vous sur le chantier.",
        faqs: [
          { q: "J'ai peu de photos de projets terminés. Est-ce un problème ?", a: "Non. On peut commencer par votre méthode, votre équipe et un projet bien raconté, puis en ajouter au fil du temps." },
          { q: "Le site peut-il réduire les appels qui ne mènent à rien ?", a: "Ça aide. Demander un budget et une date de début dès le départ dit vite aux deux parties si ça convient." },
        ],
      },
    },
  },
  {
    id: "movers",
    slug: { en: "moving-company-websites", fr: "site-web-demenageur" },
    demos: ["boreal", "rive-nord"],
    copy: {
      en: {
        name: "Movers",
        title: "Websites for Moving Companies in Canada | WEBAO",
        description: "Custom moving company websites from C$89.99/mo: quick quote requests, clear rates and dates. See 2 free designs first.",
        heading: "Websites for moving companies",
        intro: "Someone planning a move has a date, two addresses and a worry about hidden fees. We build moving sites that take the first two in under a minute and settle the third with clear rates.",
        need: "Date, from, to, size. Then a price.",
        must: ["A short quote form: moving date, both addresses and home size", "Your rates or how you calculate them, written plainly", "What is included, and what costs extra", "Insurance details and how claims work", "Notice that July 1 fills up early, for Quebec movers"],
        pages: ["Residential moves", "Office moves", "Long-distance moves", "Packing service", "Rates"],
        photos: "Your clean truck with the logo, the crew carrying something heavy properly, and wrapped furniture.",
        faqs: [
          { q: "Can the quote form ask about stairs and heavy items?", a: "Yes. We add the few questions that change your price, and leave out the ones that don't." },
          { q: "Can I show which dates are full?", a: "Yes. We can add a notice for busy periods as part of your content updates, or connect online booking." },
        ],
      },
      fr: {
        name: "Déménageurs",
        title: "Sites web pour déménageurs au Québec et au Canada | WEBAO",
        description: "Sites web sur mesure pour déménageurs dès 89,99 $/mois : demandes rapides, tarifs clairs et dates. 2 maquettes gratuites.",
        heading: "Sites web pour entreprises de déménagement",
        intro: "Une personne qui déménage a une date, deux adresses et peur des frais cachés. On conçoit des sites qui prennent les deux premières en moins d'une minute et règlent la troisième avec des tarifs clairs.",
        need: "Date, départ, arrivée, taille. Puis un prix.",
        must: ["Un court formulaire : date, les deux adresses et la taille du logement", "Vos tarifs, ou votre façon de les calculer, écrits clairement", "Ce qui est inclus et ce qui coûte plus cher", "Vos assurances et le fonctionnement des réclamations", "Un avis que le 1er juillet se remplit tôt"],
        pages: ["Déménagement résidentiel", "Déménagement de bureaux", "Longue distance", "Service d'emballage", "Tarifs"],
        photos: "Votre camion propre avec le logo, l'équipe qui transporte un gros meuble comme il faut et des meubles emballés.",
        faqs: [
          { q: "Le formulaire peut-il demander les escaliers et les objets lourds ?", a: "Oui. On ajoute les quelques questions qui changent votre prix et on laisse tomber les autres." },
          { q: "Puis-je indiquer les dates complètes ?", a: "Oui. On peut ajouter un avis pour les périodes occupées dans vos mises à jour, ou brancher la réservation en ligne." },
        ],
      },
    },
  },
  {
    id: "restaurants",
    slug: { en: "restaurant-websites", fr: "site-web-restaurant" },
    demos: ["mira", "kanso"],
    copy: {
      en: {
        name: "Restaurants",
        title: "Websites for Restaurants in Canada | WEBAO",
        description: "Custom restaurant websites from C$89.99/mo: a menu that reads well on a phone, hours, reservations and both languages. See 2 free designs first.",
        heading: "Websites for restaurants",
        intro: "Most people open a restaurant site to check three things: the menu, the hours and whether there's a table. We put all three within a thumb's reach, and we never make anyone zoom into a PDF.",
        need: "Menu, hours, table. In that order.",
        must: ["A real menu page that's easy to read on a phone, in English and French", "Today's hours and holiday closures, kept current", "A reservation button linked to the system you already use", "Your address with directions in one tap", "Allergy and dietary notes beside the dishes"],
        pages: ["Menu", "Reservations", "Private events", "Our story", "Contact and directions"],
        photos: "Five dishes in natural light, the room when it's full, and the person who cooks.",
        faqs: [
          { q: "Can I change the menu when prices change?", a: "Yes. Send the new version and we update it as part of your monthly content updates: 1 hour on Launch, 3 hours on Grow, unlimited routine updates on Scale." },
          { q: "Do I have to change my reservation system?", a: "No. We link to the one you have. If you don't have one, a phone button and a simple request form work well." },
        ],
      },
      fr: {
        name: "Restaurants",
        title: "Sites web pour restaurants au Québec et au Canada | WEBAO",
        description: "Sites web sur mesure pour restaurants dès 89,99 $/mois : menu lisible sur téléphone, heures, réservations et deux langues. 2 maquettes gratuites.",
        heading: "Sites web pour restaurants",
        intro: "On ouvre le site d'un restaurant pour vérifier trois choses : le menu, les heures et s'il reste une table. On met les trois à portée de pouce, et personne n'a à zoomer dans un PDF.",
        need: "Menu, heures, table. Dans cet ordre.",
        must: ["Une vraie page de menu, facile à lire sur un téléphone, en français et en anglais", "Les heures du jour et les fermetures des fêtes, tenues à jour", "Un bouton de réservation relié au système que vous utilisez déjà", "Votre adresse avec l'itinéraire en un toucher", "Les allergènes et les options alimentaires à côté des plats"],
        pages: ["Menu", "Réservations", "Événements privés", "Notre histoire", "Contact et itinéraire"],
        photos: "Cinq plats en lumière naturelle, la salle quand elle est pleine et la personne qui cuisine.",
        faqs: [
          { q: "Puis-je changer le menu quand les prix changent ?", a: "Oui. Envoyez la nouvelle version et on la met en ligne dans vos mises à jour mensuelles : 1 heure sur Launch, 3 heures sur Grow, mises à jour courantes illimitées sur Scale." },
          { q: "Dois-je changer de système de réservation ?", a: "Non. On relie le vôtre. Si vous n'en avez pas, un bouton d'appel et un court formulaire font bien le travail." },
        ],
      },
    },
  },
];

export const tradePath = (trade: Trade, locale: Locale): string =>
  `${locale === "fr" ? "/fr" : ""}/services/${trade.slug[locale]}/`;
