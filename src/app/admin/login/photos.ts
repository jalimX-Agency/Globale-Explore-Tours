// Real destination photography already published on the public site (Cloudflare R2 CDN, same
// files as the destination heroes). One is picked per visit, server-side, so the page feels
// different each time without any rotating carousel.
const CDN = "https://cdn.globaleexploretours.com/destinations";

export type LoginPhoto = { src: string; place: string; country: string; position: string };

export const LOGIN_PHOTOS: LoginPhoto[] = [
  { src: `${CDN}/jordanie-hero.jpg`, place: "Pétra", country: "Jordanie", position: "50% 40%" },
  { src: `${CDN}/namibie-hero.jpg`, place: "Deadvlei", country: "Namibie", position: "50% 55%" },
  { src: `${CDN}/norvege-hero.jpg`, place: "Lofoten", country: "Norvège", position: "50% 50%" },
  { src: `${CDN}/perou-hero.jpg`, place: "Machu Picchu", country: "Pérou", position: "60% 50%" },
  { src: `${CDN}/maldives-hero.jpg`, place: "Maldives", country: "Maldives", position: "50% 50%" },
];
