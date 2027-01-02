// The words of the guided visits. One idea per step, two sentences at most.

export type Step = {
  /** Where to look: the first of these that is on screen. None: the step is told in the middle of the page. */
  at?: string[];
  title: string;
  text: string;
  /** For one of the two only. */
  for?: "direction" | "apporteur";
  /** Version of the visit that brought this step. 1 when omitted. */
  since?: number;
};

const LIST = ["[data-tour=liste]"];
const FILTERS = ["[data-tour=filtres]"];
const ACTION = ["[data-page-header] > :nth-child(2)"];
const panel = (name: string) => [`#partie-${name}`, `#onglet-${name}`]; // a phone shows one part at a time, behind tabs

export const STEPS: Record<string, Step[]> = {
  apercu: [
    { for: "direction", at: ["[data-tour=chiffres]"], title: "Quatre nombres à surveiller", text: "En rouge, quelque chose vous attend. Cliquez sur le nombre pour ouvrir la liste." },
    { for: "apporteur", at: ["[data-tour=chiffres]"], title: "Vos quatre nombres", text: "Ils comptent seulement vos clients. En rouge, une personne attend votre appel." },
    { for: "direction", at: ["#a-faire"], title: "À faire aujourd'hui", text: "Vos relances et vos tâches du jour. « Mon travail » peut devenir celui d'une autre personne, ou de toute l'équipe." },
    { for: "apporteur", at: ["#a-faire"], title: "À faire aujourd'hui", text: "Les clients à rappeler et vos tâches. « + Tâche » note ce que vous ne voulez pas oublier." },
    { for: "direction", at: ["[data-tour=departs]"], title: "Prochains départs", text: "Les voyages qui partent bientôt. L'étiquette dit ce qui manque : un solde, un voyageur ou un passeport." },
    { for: "apporteur", at: ["[data-tour=departs]"], title: "Vos clients qui partent", text: "Leurs prochains voyages, et ce qui manque encore avant le départ." },
    { at: ["[data-tour=pipeline]"], title: "Où en sont vos demandes", text: "Toutes les demandes, de « Nouveau » à « Gagné ». Une étape trop pleine montre où ça bloque." },
    { at: ["[data-help]"], title: "Pour revoir cette visite", text: "Elle vous attend derrière ce bouton. Les autres pages ont aussi la leur." },
  ],
  demandes: [
    { at: FILTERS, title: "Les demandes par étape", text: "« Nouvelles » montre celles que personne n'a encore traitées. Cliquez sur une étape pour voir les autres." },
    { at: LIST, title: "Les demandes du site", text: "Un point rouge veut dire « pas encore traitée ». Ouvrez une demande pour y répondre, cochez-en plusieurs pour les traiter ensemble." },
    { at: ["[data-tour=detail]"], title: "Répondre et suivre", text: "Écrivez ou appelez d'ici, puis changez l'étape. « Ouvrir la fiche prospect » mène au client, pour préparer un devis ou le confier à un apporteur." },
  ],
  prospects: [
    { at: FILTERS, title: "Qui voulez-vous voir ?", text: "« À relancer » réunit les personnes à rappeler aujourd'hui ou en retard. Commencez votre journée par là." },
    { at: ["[data-tour=recherche]"], title: "Trouver une personne", text: "Par nom, email ou téléphone. « Filtrer » ajoute des critères, que vous pouvez enregistrer pour les retrouver." },
    { at: LIST, title: "La liste", text: "Cliquez sur un nom pour ouvrir sa fiche. Cochez plusieurs personnes pour reporter leur relance ou les étiqueter." },
    { at: ACTION, title: "Ajouter une personne", text: "Pour un client qui appelle, écrit ou passe par WhatsApp. Un nom et un moyen de le joindre suffisent." },
  ],
  fiche: [
    { at: ["[data-tour=maintenant]"], title: "À faire maintenant", text: "Le CRM vous propose la prochaine action pour cette personne. Suivez-la, il prépare la suivante." },
    { at: panel("voyages"), title: "Ses voyages", text: "Chaque projet a sa carte : la demande, le devis, puis le dossier de voyage. Ses documents sont en dessous." },
    { at: panel("suivi"), title: "Ce qui s'est dit", text: "Notez chaque appel, message ou info. La prochaine personne qui ouvre la fiche saura où vous en êtes." },
    { for: "direction", at: panel("coordonnees"), title: "Coordonnées et préférences", text: "Ce que cette personne aime, et comment la joindre. C'est aussi ici que vous la confiez à un apporteur." },
    { for: "apporteur", at: panel("coordonnees"), title: "Coordonnées et préférences", text: "Ce que cette personne aime, et comment la joindre. Le CRM s'en sert pour remplir ses voyages." },
    { at: ["[data-tour=actions]"], title: "Appeler, écrire", text: "Après un appel, le CRM vous demande ce que la personne a répondu. Les autres actions sont derrière « ••• »." },
  ],
  devis: [
    { at: FILTERS, title: "Les devis par état", text: "Brouillons, envoyés, acceptés. En rouge, ceux qui attendent une relance." },
    { at: LIST, title: "La liste", text: "Cliquez sur un devis pour l'ouvrir. Un devis envoyé ne change plus : pour le corriger, le CRM crée une nouvelle version." },
    { at: ACTION, title: "Nouveau devis", text: "Choisissez le client, puis son voyage. Le CRM remplit ce qu'il sait déjà." },
  ],
  dossiers: [
    { at: ["[data-tour=vues]"], title: "Deux façons de voir", text: "« Dossiers » pour travailler un par un, « Départs » pour voir qui part, et quand." },
    { at: FILTERS, title: "Ce qui demande votre attention", text: "« À traiter » réunit les dossiers où il manque un paiement, un voyageur ou un document." },
    { at: LIST, title: "Les dossiers de voyage", text: "Un dossier naît quand un devis est accepté. Ouvrez-le pour suivre les voyageurs, les paiements et les documents." },
    { at: ACTION, title: "Un voyage sans devis", text: "« Nouveau dossier » sert quand le voyage est vendu autrement, par téléphone par exemple." },
  ],
  apporteurs: [
    { at: ["[data-tour=chiffres]"], title: "Ce que vous devez", text: "« À verser maintenant » : ces clients ont tout payé. « À venir » : le voyage est vendu, il reste un solde." },
    { at: LIST, title: "Chaque apporteur", text: "« Verser » montre le détail, voyage par voyage. Le CRM n'envoie pas d'argent : faites le virement, puis notez-le ici." },
    { at: ACTION, title: "Ajouter un apporteur", text: "Son nom, son taux, et un accès au CRM si vous voulez. Cette personne ne verra que ses clients." },
  ],
  rapports: [
    { at: ["[data-tour=periode]"], title: "Choisir la période", text: "Toute la page la suit. « Autres dates » pour choisir un début et une fin." },
    { for: "direction", at: ["[data-tour=chiffres]"], title: "Vendu, encaissé, à encaisser", text: "Vendu : l'acompte est reçu. Encaissé : l'argent arrivé pendant la période. À encaisser : ce que les clients doivent aujourd'hui." },
    { for: "apporteur", at: ["[data-tour=chiffres]"], title: "Vos résultats", text: "Vos demandes de la période, celles qui sont vendues et celles encore en cours." },
    { for: "apporteur", at: ["[data-tour=ventes]"], title: "D'où viennent vos demandes", text: "Changez d'onglet pour comparer les destinations ou les sources. Cliquez sur une ligne pour voir ce qu'elle compte." },
    { for: "direction", at: ["[data-tour=ventes]"], title: "D'où viennent les ventes", text: "Changez d'onglet pour comparer les destinations ou les sources. Cliquez sur une ligne pour voir ce qu'elle compte." },
    { for: "direction", at: ACTION, title: "Sortir les chiffres", text: "Un fichier Excel ou CSV, avec les sujets que vous cochez. Il contient des données de clients : gardez-le en lieu sûr." },
    { for: "apporteur", at: ACTION, title: "Sortir vos chiffres", text: "Un fichier Excel ou CSV de vos demandes, avec les sujets que vous cochez." },
  ],

  // The pages below never start their visit by themselves.
  "devis-detail": [
    { title: "Un devis", text: "Le client reçoit exactement l'aperçu que vous voyez. Tant que le devis n'est pas envoyé, tout peut changer." },
    { at: ["[data-tour=saisie]"], title: "Ce que vous remplissez", text: "Le voyage, les prix et les conditions, de haut en bas. Le total se calcule tout seul." },
    { at: ["[data-tour=papier]"], title: "Ce que le client verra", text: "L'aperçu suit ce que vous tapez. Relisez-le avant d'envoyer." },
  ],
  dossier: [
    { at: ["[aria-label='Prochaine étape']"], title: "La prochaine étape", text: "Le CRM dit ce qui manque et propose l'action. Le dossier avance tout seul quand c'est fait." },
    { at: ["[aria-labelledby=voyageurs]"], title: "Les voyageurs", text: "Nom, date de naissance et passeport de chacun. « Demander au client » prépare l'email." },
    { for: "direction", at: ["[aria-labelledby=paiements]"], title: "Les paiements", text: "Notez chaque somme dès qu'elle est sur le compte. C'est ce qui confirme le voyage." },
    { for: "apporteur", at: ["[aria-labelledby=paiements]"], title: "Les paiements", text: "L'agence note les sommes reçues. Vous voyez ici ce qui reste à payer." },
    { at: ["[aria-labelledby=documents]"], title: "Les documents", text: "Passeports, billets, programme, contrat. Cochez-en plusieurs pour les envoyer au client en un email." },
  ],
  apporteur: [
    { at: ["[data-tour=chiffres]"], title: "Ses commissions", text: "Ce que vous lui devez maintenant, ce qui viendra, et ce qui est déjà versé." },
    { at: ["[aria-labelledby=a-verser]"], title: "À verser", text: "Les voyages dont le client a tout payé. Faites le virement, puis notez-le ici." },
    { at: ["[data-tour=acces]"], title: "Son accès", text: "Renvoyez un lien en cas de mot de passe perdu, ou désactivez la personne quand elle part. Ses clients restent dans le CRM." },
  ],
  pipeline: [
    { title: "Le pipeline", text: "Une colonne par étape, une carte par demande. Vous voyez d'un coup d'œil où en est chaque vente." },
    { at: LIST, title: "Faire avancer une demande", text: "Déplacez la carte vers l'étape suivante, ou ouvrez-la pour aller sur la fiche. Une demande perdue vous demande la raison." },
  ],
  produits: [
    { title: "Les produits", text: "Assurance, transfert, visite : ce que vous vendez en plus d'un voyage. Ils s'ajoutent à un devis en un clic, avec leur prix." },
    { at: LIST, title: "La liste", text: "Un prix changé ici ne change pas les devis déjà faits." },
  ],
  agences: [
    { title: "Les agences partenaires", text: "Celles qui organisent vos voyages sur place, et celles qui vous envoient des clients. Vous les reliez ensuite à un dossier." },
    { at: ACTION, title: "Ajouter une agence", text: "Son nom et ce qu'elle fait suffisent. Le contact et les conditions peuvent attendre." },
  ],
  agence: [
    { title: "Une agence partenaire", text: "Ses contacts, ses conditions, et les dossiers où elle intervient." },
    { at: ["[aria-labelledby=contacts]"], title: "Qui appeler", text: "Ajoutez chaque personne à joindre, avec son téléphone ou WhatsApp." },
  ],
  commissions: [
    { title: "Vos commissions", text: "Une commission est due quand le client a tout payé. L'agence vous la verse, puis la note ici." },
    { at: ["[data-tour=chiffres]"], title: "Vos trois montants", text: "Ce qui est à recevoir, ce qui viendra quand vos clients auront tout payé, et ce que vous avez déjà reçu." },
  ],
  messages: [
    { at: FILTERS, title: "Les messages du site", text: "Ce que les visiteurs écrivent depuis la page Contact. « Non lus » d'abord." },
    { at: LIST, title: "La liste", text: "Ouvrez un message pour le lire et y répondre. Il devient lu tout seul." },
  ],
  abonnes: [
    { title: "Les abonnés", text: "Les personnes qui ont demandé la newsletter en bas du site. Le CRM garde la liste, mais n'envoie pas de newsletter." },
    { at: LIST, title: "La liste", text: "Seules les adresses confirmées peuvent recevoir vos offres." },
  ],
  importer: [
    { title: "Reprendre un fichier", text: "Excel ou CSV, 5 000 lignes au plus. Le CRM reconnaît les colonnes et repère les doublons." },
    { title: "Rien ne part sans vous", text: "Vous vérifiez les colonnes, puis les erreurs. Les fiches sont créées seulement à la fin, quand vous confirmez." },
  ],
  modeles: [
    { title: "Les modèles d'emails", text: "Le texte de chaque email que le CRM prépare. Un seul part tout seul : l'accusé de réception. Les autres attendent toujours votre clic." },
  ],
  reglages: [
    { title: "Les réglages", text: "Une étiquette orange montre ce qu'il reste à compléter." },
    { at: ["[aria-labelledby=agency]"], title: "Votre agence", text: "Commencez par le compte bancaire : sans lui, vos devis partent sans IBAN." },
    { at: ["[aria-labelledby=site]"], title: "Le site public", text: "Les voyages, les destinations et les articles que voient vos visiteurs." },
  ],
  banque: [
    { title: "Le compte bancaire", text: "Il apparaît au bas de vos devis et dans les emails de paiement, jamais sur le site. Vérifiez chaque chiffre avec votre RIB." },
  ],
  equipe: [
    { title: "Trois rôles", text: "Direction : tout le CRM et le site. Administrateur technique : la même chose, et les sauvegardes. Apporteur : seulement ses clients." },
    { at: LIST, title: "Aider ou couper un accès", text: "Cliquez sur une personne : nouveau mot de passe, appareil perdu, départ de l'équipe." },
    { at: ACTION, title: "Ajouter une personne", text: "Elle reçoit un lien pour choisir son mot de passe. Il marche 7 jours." },
  ],
  donnees: [
    { title: "Les données personnelles", text: "Un client demande ses données, ou leur effacement ? Ouvrez sa fiche, puis « ••• ». Vous avez un mois pour répondre." },
    { title: "Ce qui s'efface", text: "Les passeports s'effacent tout seuls. Pour les fiches, le CRM vous prévient et vous décidez." },
  ],
  registre: [
    { title: "Le registre", text: "Le document à montrer à la CNIL si elle le demande. Complétez le pays et la date d'accord de chaque prestataire, puis téléchargez-le." },
  ],
  journal: [
    { title: "Le journal", text: "Qui a fait quoi, et quand, sur 12 mois. Personne ne peut le modifier." },
    { at: FILTERS, title: "Chercher", text: "Par personne, par période ou par sujet. Utile quand une fiche a changé ou disparu." },
  ],
  sauvegardes: [
    { title: "Les sauvegardes", text: "Une copie chiffrée du CRM chaque nuit. Cette page dit quand la dernière a réussi, et comment la reprendre." },
  ],
  profil: [
    { title: "Votre profil", text: "Votre mot de passe, et la double vérification, par votre téléphone ou par email. Avec l'application, gardez vos codes de secours ailleurs que sur ce téléphone." },
  ],
  regions: [
    { title: "Les régions", text: "Les grandes zones du site, comme l'Afrique ou l'Asie. Chacune réunit ses destinations." },
    { at: LIST, title: "La liste", text: "Cliquez sur une région pour changer son texte ou sa photo." },
  ],
  destinations: [
    { title: "Les destinations", text: "Les pages qui présentent un pays. Elles réunissent ses voyages." },
    { at: LIST, title: "La liste", text: "Cliquez sur une destination pour changer son texte ou sa photo." },
  ],
  voyages: [
    { title: "Les voyages du site", text: "Programme, prix, photos et questions. Masquez un voyage au lieu de le supprimer : il reste prêt à revenir." },
    { at: LIST, title: "La liste", text: "Cherchez par nom, ou filtrez par pays. Cochez-en plusieurs pour les traiter ensemble." },
  ],
  experiences: [
    { title: "Les expériences", text: "Les envies de voyage : aventure, famille, lune de miel. Chaque page réunit les voyages qui y répondent." },
    { at: LIST, title: "La liste", text: "Cliquez sur une expérience pour la modifier." },
  ],
  blog: [
    { title: "Le blog", text: "Un article est publié tout seul chaque matin. Vous pouvez aussi écrire les vôtres, et corriger ceux déjà en ligne." },
    { at: LIST, title: "La liste", text: "Cliquez sur un article pour le modifier ou le retirer du site." },
  ],
  planning: [
    { title: "Le planning du blog", text: "Les sujets des prochains articles, dans l'ordre. Ajoutez les vôtres, ou retirez ceux qui ne vous plaisent pas." },
  ],
  temoignages: [
    { title: "Les témoignages", text: "Les avis affichés sur le site. Ne publiez que de vrais avis de clients." },
    { at: LIST, title: "La liste", text: "Cliquez sur un avis pour le corriger." },
  ],
  editeur: [
    { title: "Modifier une page du site", text: "Changez le français, puis l'anglais et l'espagnol : une langue oubliée se voit sur le site. Ce que vous enregistrez est en ligne tout de suite." },
  ],
};
