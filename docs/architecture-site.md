# Plan du site public

Trois langues, une adresse par langue : `/fr`, `/en`, `/es`. Les pages sont dans `src/app/[locale]/`. L'hébergement, les variables et le CRM sont décrits dans [technique.md](technique.md).

## Pages

```
/                                                  Accueil
/destinations/[region]                             Région
/destinations/[region]/[pays]                      Destination
/destinations/[region]/[pays]/[voyage]             Fiche d'un voyage
/excursions/[slug]                                 Fiche d'une excursion
/experience-types, /experience-types/[...]         Envies de voyage
/trouver-mon-voyage, /trouver-mon-voyage/resultats Aide au choix
/faire-une-demande, /faire-une-demande/[voyage]    Demande de voyage (arrive dans le CRM)
/contact                                           Message (arrive dans le CRM)
/blog, /blog/[slug]                                Articles
/newsletter/[etape]                                Confirmer ou arrêter la newsletter
/a-propos, /agence-de-voyage-valenciennes          L'agence
/mentions-legales, /politique-de-confidentialite, /conditions-de-reservation
```

Les anciennes adresses (`/reserver`, `/trip/…`, `/francais/…`) renvoient vers les nouvelles : voir `redirects` dans `next.config.ts`.

## Contenu

Le contenu vit dans la base Neon (`prisma/schema.prisma`) et se modifie dans la console, sous Réglages, « Site web public » : régions, destinations, voyages, expériences, articles, témoignages. Chaque texte existe en français, anglais et espagnol.

Les demandes et les messages n'y sont plus gardés. Ils vont dans le CRM ; Neon ne les retient que si le CRM ne répond pas, le temps de les renvoyer. Les modèles `Booking` et `ContactMessage` servent à cette attente.

## Vitesse et coûts

- Les pages publiques sont gardées en cache 7 jours et rafraîchies à chaque enregistrement (`src/lib/revalidateSite.ts`). Un changement fait directement en base demande un appel à `/api/revalidate`.
- Les photos sont sur Cloudflare R2, jamais dans le dépôt.
- L'offre gratuite de Neon limite les heures de calcul du mois : toute nouvelle page publique doit lire la base à travers le cache.
