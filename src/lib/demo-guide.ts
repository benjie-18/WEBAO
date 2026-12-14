// Gallery-only copy stays out of the shortlist and checkout bundles.
export const tasks = ["call", "quote", "book", "shop", "work", "explore"] as const;
type Task = typeof tasks[number];
export const featured = ["leduc", "boreal", "sora"];

export const guide: Record<string, { task: Task; en: string; fr: string }> = {
  "leduc": {
    task: "call",
    en: "See how a burst pipe gets a phone number and a routine repair gets a price list.",
    fr: "Pour un tuyau crevé, le numéro est bien en vue. Pour un entretien, consultez les tarifs.",
  },
  "nora": {
    task: "call",
    en: "Follow an emergency call from dispatch to a signed work order.",
    fr: "Suivez une urgence de la répartition à la signature du bon de travail.",
  },
  "extreme-climat": {
    task: "call",
    en: "Switch between a winter breakdown and a summer heat wave.",
    fr: "Passez de la panne en hiver à la canicule en été.",
  },
  "toitures-tempete": {
    task: "call",
    en: "Trace the steps from the first storm alert to a watertight roof.",
    fr: "Suivez les étapes de l’alerte météo à la mise hors d’eau du toit.",
  },
  "confort-76": {
    task: "call",
    en: "See how the service number stays within reach beside seasonal offers.",
    fr: "Repérez le numéro de service à côté des offres saisonnières.",
  },
  "boreal": {
    task: "quote",
    en: "Change the size of a move and watch the estimated price range update.",
    fr: "Changez la taille du déménagement pour voir la fourchette de prix évoluer.",
  },
  "rive-nord": {
    task: "quote",
    en: "Check crew availability alongside the moving estimate.",
    fr: "Comparez les disponibilités des équipes et le coût du déménagement.",
  },
  "finition-r": {
    task: "quote",
    en: "Slide between before and after photos, then check the rates.",
    fr: "Faites glisser le séparateur avant-après, puis vérifiez les tarifs.",
  },
  "debit": {
    task: "quote",
    en: "Look up a plumbing service and inspect the test records behind it.",
    fr: "Repérez un service de plomberie et consultez les relevés d’essais.",
  },
  "bec-fin": {
    task: "quote",
    en: "Browse bathroom projects as a menu of individual jobs.",
    fr: "Parcourez les travaux de salle de bain comme un menu à la carte.",
  },
  "voltige": {
    task: "quote",
    en: "Check panel specifications against credentials and job reports.",
    fr: "Consultez les fiches des panneaux, les certifications et les rapports de chantier.",
  },
  "21-degres": {
    task: "quote",
    en: "Try the thermostat to explore heating and cooling services.",
    fr: "Réglez le thermostat pour explorer le chauffage et la climatisation.",
  },
  "zenith": {
    task: "quote",
    en: "See what an aerial roof inspection reveals before asking for a price.",
    fr: "Voyez ce que révèle une inspection aérienne avant de demander un prix.",
  },
  "toit-fils": {
    task: "quote",
    en: "Read the written guarantee before describing your roof.",
    fr: "Lisez la garantie écrite avant de décrire votre toiture.",
  },
  "chantier-brut": {
    task: "quote",
    en: "Check the site rules and recent builds before contacting the crew.",
    fr: "Consultez les règles de chantier et les réalisations récentes avant d’appeler.",
  },
  "boise": {
    task: "quote",
    en: "Find the right landscaping work by season.",
    fr: "Trouvez les travaux paysagers à prévoir pour chaque saison.",
  },
  "atelier-nord": {
    task: "quote",
    en: "Go from a mechanic’s job log to the rate card and work order.",
    fr: "Passez du registre de l’atelier aux tarifs et au bon de travail.",
  },
  "maximal": {
    task: "quote",
    en: "Compare creative packages laid out as admission tickets.",
    fr: "Comparez les forfaits créatifs présentés comme des billets de spectacle.",
  },
  "pouf": {
    task: "quote",
    en: "Open a character’s specifications before choosing a design package.",
    fr: "Ouvrez la fiche d’un personnage avant de choisir un forfait de création.",
  },
  "sora": {
    task: "book",
    en: "Choose a day and a time to see the appointment summary take shape.",
    fr: "Choisissez un jour et une heure pour voir le résumé du rendez-vous.",
  },
  "noctua": {
    task: "book",
    en: "Check the night sky, then choose a telescope session on the orbit.",
    fr: "Consultez le ciel du soir et choisissez une séance sur l’orbite.",
  },
  "mira": {
    task: "book",
    en: "Read the wood-fired menu and find the reservation details.",
    fr: "Parcourez le menu au feu de bois et trouvez les renseignements pour réserver.",
  },
  "lune": {
    task: "book",
    en: "Match a workout to a weekday before trying a class.",
    fr: "Choisissez un entraînement dans l’horaire avant un cours d’essai.",
  },
  "maison-lune": {
    task: "book",
    en: "Explore four lakeside rooms and their available dates.",
    fr: "Explorez quatre chambres au bord du lac et leurs dates disponibles.",
  },
  "encre-brute": {
    task: "book",
    en: "Meet the artists and find a flash design to claim.",
    fr: "Découvrez les artistes et choisissez un motif flash à réserver.",
  },
  "verte": {
    task: "shop",
    en: "Pick groceries from today’s selection and check your basket.",
    fr: "Faites votre choix parmi les produits du jour et consultez votre panier.",
  },
  "sneaker-pro": {
    task: "shop",
    en: "Compare three silhouettes before picking a pair.",
    fr: "Comparez trois silhouettes avant de choisir une paire.",
  },
  "onde": {
    task: "shop",
    en: "Compare three audio products and try the different finishes.",
    fr: "Comparez trois appareils audio et essayez les différents finis.",
  },
  "lisiere": {
    task: "shop",
    en: "Edit the weaving draft and see how the pattern changes.",
    fr: "Modifiez la grille de tissage pour voir le motif changer.",
  },
  "sahara-sage": {
    task: "shop",
    en: "Explore the numbered objects in each furnished room.",
    fr: "Explorez les objets numérotés dans chaque pièce meublée.",
  },
  "brume": {
    task: "shop",
    en: "Follow a scent from morning to night through four fragrances.",
    fr: "Suivez le fil de la journée à travers quatre parfums.",
  },
  "papier-ciseaux": {
    task: "shop",
    en: "Check the supply list and spot upcoming events on the noticeboard.",
    fr: "Parcourez les fournitures et repérez les événements au babillard.",
  },
  "cyberdoll": {
    task: "shop",
    en: "Flip through a fashion editorial that doubles as a product list.",
    fr: "Feuilletez un magazine de mode qui sert aussi de catalogue.",
  },
  "kanso": {
    task: "shop",
    en: "Compare teas by leaf, preparation and serving notes.",
    fr: "Comparez les thés selon les feuilles, la préparation et le service.",
  },
  "vhs-dreams": {
    task: "shop",
    en: "Browse the track list and the label’s merchandise together.",
    fr: "Parcourez les pistes musicales et les articles de la maison de disques.",
  },
  "atelier-caractere": {
    task: "shop",
    en: "Type your own words into the type specimen.",
    fr: "Essayez vos propres mots dans le spécimen typographique.",
  },
  "forma": {
    task: "work",
    en: "See how each interior project leads into a scope of work.",
    fr: "Passez des photos d’intérieur au détail des travaux réalisés.",
  },
  "esquisse": {
    task: "work",
    en: "Compare early architectural sketches with the finished concepts.",
    fr: "Comparez les croquis d’architecture aux concepts finaux.",
  },
  "maison-dore": {
    task: "work",
    en: "Follow an interior renovation from the sketch to handover.",
    fr: "Suivez une rénovation intérieure du croquis à la remise des clés.",
  },
  "lueur": {
    task: "work",
    en: "See how three layers of lighting change a room.",
    fr: "Découvrez l’effet de trois niveaux d’éclairage dans une pièce.",
  },
  "studio-reve": {
    task: "work",
    en: "Follow a sequence of dreamlike scenes into a creative brief.",
    fr: "Parcourez des scènes oniriques avant de décrire votre projet.",
  },
  "pixelforge": {
    task: "work",
    en: "Browse the game lineup and read the latest patch notes.",
    fr: "Explorez les jeux et consultez les notes de mise à jour.",
  },
  "tactile": {
    task: "explore",
    en: "Try the home controls before looking through the rooms.",
    fr: "Essayez les commandes domotiques avant de visiter les pièces.",
  },
  "prism": {
    task: "explore",
    en: "Explore card controls and spending patterns inside a sample account.",
    fr: "Explorez les cartes et les dépenses d’un compte fictif.",
  },
  "lattice": {
    task: "explore",
    en: "Inspect the workspace one tool at a time, from docs to automations.",
    fr: "Explorez les outils de travail, des documents aux automatisations.",
  },
  "hexline": {
    task: "explore",
    en: "Use terminal commands to navigate the service descriptions.",
    fr: "Utilisez les commandes du terminal pour parcourir les services.",
  },
  "aeris": {
    task: "explore",
    en: "Explore the energy pod’s features and technical specifications.",
    fr: "Explorez les fonctions et la fiche technique du module énergétique.",
  },
};
