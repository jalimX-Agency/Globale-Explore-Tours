"use server";

import { revalidatePath } from "next/cache";
import { revalidateDestination } from "@/lib/revalidateSite";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions, isCrmOnly } from "@/lib/auth";
import { db } from "@/lib/db";
import type { BulkResult } from "@/components/admin/bulk";
import { SLUG_TAKEN, type SaveResult } from "@/components/admin/editor/save-result";
import { extractR2Urls, cleanupOrphanedR2Urls } from "@/lib/r2";
import { destinationFormSchema, type DestinationFormValues } from "./schema";

async function assertAdmin() {
  const session = await getServerSession(authOptions);
  if (!session || isCrmOnly(session)) throw new Error("Unauthorized");
}

type TransactionClient = Parameters<Parameters<typeof db.$transaction>[0]>[0];

// Content blocks / team members / FAQs are simple leaf rows with no children and nothing
// external references their ids, so the cheapest correct way to sync them on every save
// is: delete all existing rows for this destination, then recreate them from the form —
// no diffing needed, and it can't leave orphans.
async function syncChildren(destinationId: string, values: DestinationFormValues, tx: TransactionClient) {
  await tx.contentBlock.deleteMany({ where: { destinationId } });
  await tx.teamMember.deleteMany({ where: { destinationId } });
  await tx.faq.deleteMany({ where: { destinationId } });

  // The form splits content blocks into three per-section arrays (see schema.ts) so the
  // "Contenu" tab can render them as separate always-visible sections instead of one flat
  // list with a section picker; `order` only needs to be meaningful within each section
  // since the public page always filters by section before sorting.
  const sectionedBlocks = [
    ...values.seeAndDoBlocks.map((b, i) => ({ ...b, section: "seeAndDo" as const, order: i })),
    ...values.bestOfBlocks.map((b, i) => ({ ...b, section: "bestOf" as const, order: i })),
    ...values.clientLovedBlocks.map((b, i) => ({ ...b, section: "clientLoved" as const, order: i })),
  ];
  if (sectionedBlocks.length) {
    await tx.contentBlock.createMany({
      data: sectionedBlocks.map((b) => ({ ...b, destinationId })),
    });
  }
  if (values.teamMembers.length) {
    await tx.teamMember.createMany({
      data: values.teamMembers.map((m, i) => ({ ...m, destinationId, order: i })),
    });
  }
  if (values.faqs.length) {
    await tx.faq.createMany({
      data: values.faqs.map((f, i) => ({ ...f, destinationId, order: i })),
    });
  }
}

export async function createDestination(raw: DestinationFormValues): Promise<SaveResult> {
  await assertAdmin();
  const values = destinationFormSchema.parse(raw);
  if (await db.destination.findFirst({ where: { slug: values.slug }, select: { id: true } })) return SLUG_TAKEN;

  // Neon's serverless compute can cold-start on a connection that's been idle for a
  // while (very plausible for an admin tool used sporadically through the day), which
  // alone can eat several seconds — comfortably enough to blow past Prisma's 5s default
  // interactive-transaction timeout on a write this size. 15s gives the cold start room
  // without masking a truly stuck transaction.
  const destination = await db.$transaction(async (tx) => {
    const created = await tx.destination.create({
      data: {
        name: values.name,
        nameEn: values.nameEn,
        nameEs: values.nameEs,
        slug: values.slug,
        region: values.region,
        regionEn: values.regionEn,
        regionEs: values.regionEs,
        regionSlug: values.regionSlug,
        description: values.description,
        descriptionEn: values.descriptionEn,
        descriptionEs: values.descriptionEs,
        overviewHeading: values.overviewHeading,
        overviewHeadingEn: values.overviewHeadingEn,
        overviewHeadingEs: values.overviewHeadingEs,
        descriptionMore: values.descriptionMore,
        descriptionMoreEn: values.descriptionMoreEn,
        descriptionMoreEs: values.descriptionMoreEs,
        heroImage: values.heroImage,
        order: values.order,
        featured: values.featured,
      },
    });
    await syncChildren(created.id, values, tx);
    return created;
  }, { timeout: 15000 });

  revalidatePath("/admin/destinations");
  revalidateDestination(destination.id, [values]);
  redirect(`/admin/destinations/${destination.id}`);
}

export async function updateDestination(id: string, raw: DestinationFormValues): Promise<SaveResult> {
  await assertAdmin();
  const values = destinationFormSchema.parse(raw);
  if (await db.destination.findFirst({ where: { slug: values.slug, NOT: { id } }, select: { id: true } })) return SLUG_TAKEN;

  // Snapshot every R2 URL this destination references before the write (hero image, content
  // block images, team photos) so anything removed or replaced can be cleaned up from R2
  // once the save has actually succeeded.
  const before = await db.destination.findUnique({
    where: { id },
    include: { contentBlocks: true, team: true },
  });

  // See the matching comment in createDestination above for why this needs a longer
  // timeout than Prisma's 5s default.
  await db.$transaction(async (tx) => {
    await tx.destination.update({
      where: { id },
      data: {
        name: values.name,
        nameEn: values.nameEn,
        nameEs: values.nameEs,
        slug: values.slug,
        region: values.region,
        regionEn: values.regionEn,
        regionEs: values.regionEs,
        regionSlug: values.regionSlug,
        description: values.description,
        descriptionEn: values.descriptionEn,
        descriptionEs: values.descriptionEs,
        overviewHeading: values.overviewHeading,
        overviewHeadingEn: values.overviewHeadingEn,
        overviewHeadingEs: values.overviewHeadingEs,
        descriptionMore: values.descriptionMore,
        descriptionMoreEn: values.descriptionMoreEn,
        descriptionMoreEs: values.descriptionMoreEs,
        heroImage: values.heroImage,
        order: values.order,
        featured: values.featured,
      },
    });
    await syncChildren(id, values, tx);
  }, { timeout: 15000 });

  if (before) await cleanupOrphanedR2Urls(extractR2Urls(before), extractR2Urls(values));

  revalidatePath("/admin/destinations");
  revalidateDestination(id, before ? [before, values] : [values]);
}

export async function deleteDestination(id: string) {
  await assertAdmin();
  if ((await removeDestinations([id])) === 0) throw new Error("This destination still has trips");
}

export async function bulkDestinations(ids: string[], action: "feature" | "unfeature" | "delete"): Promise<BulkResult> {
  await assertAdmin();
  if (action === "delete") return { done: await removeDestinations(ids) };

  const featured = action === "feature";
  const destinations = await db.destination.findMany({
    where: { id: { in: ids }, featured: !featured },
    select: { id: true, slug: true, regionSlug: true },
  });
  await db.destination.updateMany({ where: { id: { in: destinations.map((d) => d.id) } }, data: { featured } });

  revalidatePath("/admin/destinations");
  for (const d of destinations) revalidateDestination(d.id, [d]);
  return { done: destinations.length };
}

/** A destination that still has trips, hidden ones included, is kept. */
async function removeDestinations(ids: string[]) {
  const before = await db.destination.findMany({
    where: { id: { in: ids }, tours: { none: {} } },
    include: { contentBlocks: true, team: true },
  });
  const found = before.map((d) => d.id);

  // These relations are optional, so the database would keep the rows, detached, instead of deleting them.
  await db.$transaction([
    db.contentBlock.deleteMany({ where: { destinationId: { in: found } } }),
    db.teamMember.deleteMany({ where: { destinationId: { in: found } } }),
    db.faq.deleteMany({ where: { destinationId: { in: found } } }),
    db.destination.deleteMany({ where: { id: { in: found } } }),
  ]);

  after(() => cleanupOrphanedR2Urls(extractR2Urls(before), new Set()));

  revalidatePath("/admin/destinations");
  for (const d of before) revalidateDestination(d.id, [d]);
  return before.length;
}

export async function getRegionOptions() {
  const rows = await db.destination.findMany({
    distinct: ["regionSlug"],
    select: { regionSlug: true, region: true, regionEn: true, regionEs: true },
    orderBy: { regionSlug: "asc" },
  });
  return rows;
}
