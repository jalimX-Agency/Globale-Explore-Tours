// Hides every trip that is not a Voyamar trip (the old Black Tomato-style demo trips): sets
// Tour.hidden = true. Nothing is deleted; the trip URL then redirects to its destination page.
// The Voyamar trips are the slugs listed in scripts/voyamar-priority.ts (the source of truth).
//
//   npx tsx scripts/voyamar-hide.ts            dry run: prints what would change, writes nothing
//   npx tsx scripts/voyamar-hide.ts --apply    hides them, after saving the list of ids to docs/voyamar/backup/
//   npx tsx scripts/voyamar-hide.ts --restore  shows them again (reads the latest saved list)
//
// Safe to re-run. Refuses to hide a trip that has booking requests attached.
// After --apply / --restore, refresh the site: POST /api/revalidate (see src/lib/revalidateSite.ts).

process.loadEnvFile(".env");
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const PRIORITY_FILE = "scripts/voyamar-priority.ts";
const BACKUP_DIR = "docs/voyamar/backup";

function voyamarSlugs(): Set<string> {
  // The priority script runs on import, so its slug lists are read as text instead.
  const text = readFileSync(PRIORITY_FILE, "utf8");
  const found = new Set([...text.matchAll(/["']([a-z0-9-]+-\d+j[a-z0-9-]*)["']/g)].map((m) => m[1]));
  if (found.size < 300) throw new Error(`Only ${found.size} Voyamar slugs found in ${PRIORITY_FILE}; expected ~344. Aborting.`);
  return found;
}

async function main() {
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient();
  const apply = process.argv.includes("--apply");
  const restore = process.argv.includes("--restore");
  try {
    if (restore) {
      const files = existsSync(BACKUP_DIR) ? readdirSync(BACKUP_DIR).filter((f) => f.startsWith("hidden-") && f.endsWith(".json")).sort() : [];
      if (!files.length) throw new Error("No saved hidden-*.json list found.");
      const ids: string[] = JSON.parse(readFileSync(`${BACKUP_DIR}/${files[files.length - 1]}`, "utf8")).ids;
      const r = await db.tour.updateMany({ where: { id: { in: ids } }, data: { hidden: false } });
      console.log(`restored ${r.count} trips from ${files[files.length - 1]}`);
      return;
    }

    const keep = voyamarSlugs();
    const all = await db.tour.findMany({ select: { id: true, slug: true, hidden: true, _count: { select: { bookings: true } } } });
    const missing = [...keep].filter((s) => !all.some((t) => t.slug === s));
    if (missing.length) throw new Error(`Voyamar slugs missing from the database (${missing.length}): ${missing.slice(0, 5).join(", ")}…`);

    const toHide = all.filter((t) => !keep.has(t.slug));
    const withBookings = toHide.filter((t) => t._count.bookings > 0);
    if (withBookings.length) throw new Error(`Trips with booking requests, not hiding: ${withBookings.map((t) => t.slug).join(", ")}`);

    // Hidden trips that ARE Voyamar would be a mistake (e.g. a previous manual hide).
    const wronglyHidden = all.filter((t) => keep.has(t.slug) && t.hidden);
    console.log(`trips: ${all.length}  voyamar (kept visible): ${keep.size}  to hide: ${toHide.length}  already hidden: ${toHide.filter((t) => t.hidden).length}`);
    if (wronglyHidden.length) console.log(`warning: ${wronglyHidden.length} Voyamar trips are hidden right now: ${wronglyHidden.map((t) => t.slug).join(", ")}`);

    if (!apply) {
      console.log("dry run: nothing written. Add --apply to hide them.");
      return;
    }
    mkdirSync(BACKUP_DIR, { recursive: true });
    const file = `${BACKUP_DIR}/hidden-${new Date().toISOString().slice(0, 10)}.json`;
    writeFileSync(file, JSON.stringify({ ids: toHide.map((t) => t.id), slugs: toHide.map((t) => t.slug) }, null, 1));
    const r = await db.tour.updateMany({ where: { id: { in: toHide.map((t) => t.id) } }, data: { hidden: true } });
    console.log(`hidden ${r.count} trips (list saved: ${file})`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
