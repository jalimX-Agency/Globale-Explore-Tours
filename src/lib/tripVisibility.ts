// A trip with hidden = true stays in the database (and in the admin) but is not shown on the
// public site: it is left out of every listing, the sitemap and llms.txt, and its URL redirects
// to its destination page. Every public tour query must spread VISIBLE_TOUR into its `where`.
export const VISIBLE_TOUR = { hidden: false } as const;

// A destination is shown publicly only while it has at least one visible trip; otherwise its
// page would be empty. Use in `where` of db.destination queries that feed public listings.
export const DESTINATION_WITH_TRIPS = { tours: { some: VISIBLE_TOUR } } as const;
