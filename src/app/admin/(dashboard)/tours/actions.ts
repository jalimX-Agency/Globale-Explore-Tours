"use server";

import { revalidatePath } from "next/cache";
import { revalidateTour } from "@/lib/revalidateSite";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions, isCrmOnly } from "@/lib/auth";
import { db } from "@/lib/db";
import type { BulkResult } from "@/components/admin/bulk";
import { SLUG_TAKEN, type SaveResult } from "@/components/admin/editor/save-result";
import { extractR2Urls, cleanupOrphanedR2Urls } from "@/lib/r2";
import { formatDuration, formatWhenLabel } from "@/lib/tourFormatting";
import { tourFormSchema, type TourFormValues } from "./schema";

async function assertAdmin() {
  const session = await getServerSession(authOptions);
  if (!session || isCrmOnly(session)) throw new Error("Unauthorized");
}

type TransactionClient = Parameters<Parameters<typeof db.$transaction>[0]>[0];

// duration/whenLabel and their En/Es siblings are generated here, never taken directly from
// admin input — the admin only ever edits durationValue+durationUnit and bestMonths (a Select
// and a checkbox grid), which can't be typo'd into an inconsistent or unparseable string the
// way free text could.
function tourData(values: TourFormValues) {
  const duration = formatDuration(values.durationValue, values.durationUnit);
  const whenLabel = formatWhenLabel(values.bestMonths);
  return {
    name: values.name,
    nameEn: values.nameEn,
    nameEs: values.nameEs,
    slug: values.slug,
    tagline: values.tagline,
    taglineEn: values.taglineEn,
    taglineEs: values.taglineEs,
    description: values.description,
    descriptionEn: values.descriptionEn,
    descriptionEs: values.descriptionEs,
    longDescription: values.longDescription,
    longDescriptionEn: values.longDescriptionEn,
    longDescriptionEs: values.longDescriptionEs,
    price: values.price,
    originalPrice: values.originalPrice,
    currency: values.currency,
    durationValue: values.durationValue,
    durationUnit: values.durationUnit,
    duration: duration.fr,
    durationEn: duration.en,
    durationEs: duration.es,
    includes: values.includes,
    includesEn: values.includesEn,
    includesEs: values.includesEs,
    category: values.category,
    theme: values.theme,
    feeling: values.feeling,
    bestMonths: values.bestMonths,
    travelerTypes: values.travelerTypes,
    maxGuests: values.maxGuests,
    departureFrom: values.departureFrom,
    image: values.image,
    images: values.images,
    featured: values.featured,
    hidden: values.hidden,
    order: values.order,
    format: values.format,
    mapImage: values.mapImage,
    whenLabel: whenLabel.fr,
    whenLabelEn: whenLabel.en,
    whenLabelEs: whenLabel.es,
  };
}

// Sections/hotels/chapters+days are simple leaf rows with nothing external referencing
// their ids, so — same as destinations' syncChildren — the cheapest correct sync on every
// save is delete-then-recreate, no diffing needed.
//
// Chapters can't use a flat `createMany` like the others: each chapter's days need its
// freshly-generated id as `chapterId`, which only exists after the chapter row itself is
// created. So chapters are created one at a time, each immediately followed by its days.
//
// `itineraryDay` rows (both bare and chapter-linked) are deleted before chapters — bare
// ones have no chapter to cascade from, and this also sidesteps `ItineraryDay.tour` not
// declaring `onDelete: Cascade` (unlike TourSection/TourHotel/JourneyChapter, which do).
async function syncChildren(tourId: string, values: TourFormValues, tx: TransactionClient) {
  await tx.itineraryDay.deleteMany({ where: { tourId } });
  await tx.tourSection.deleteMany({ where: { tourId } });
  await tx.tourHotel.deleteMany({ where: { tourId } });
  await tx.journeyChapter.deleteMany({ where: { tourId } });

  if (values.sections.length) {
    await tx.tourSection.createMany({
      data: values.sections.map((s, i) => ({ ...s, tourId, order: i })),
    });
  }
  if (values.hotels.length) {
    await tx.tourHotel.createMany({
      data: values.hotels.map((h, i) => ({ ...h, tourId, order: i })),
    });
  }
  for (let i = 0; i < values.chapters.length; i++) {
    const { days, ...chapter } = values.chapters[i];
    const created = await tx.journeyChapter.create({
      data: { ...chapter, tourId, order: i },
    });
    if (days.length) {
      await tx.itineraryDay.createMany({
        data: days.map((d, j) => ({ ...d, tourId, chapterId: created.id, order: j })),
      });
    }
  }
}

export async function createTour(destinationId: string, raw: TourFormValues): Promise<SaveResult> {
  await assertAdmin();
  const values = tourFormSchema.parse(raw);
  if (await db.tour.findFirst({ where: { slug: values.slug }, select: { id: true } })) return SLUG_TAKEN;

  const tour = await db.$transaction(
    async (tx) => {
      const created = await tx.tour.create({ data: { ...tourData(values), destinationId }, include: { destination: { select: { regionSlug: true } } } });
      await syncChildren(created.id, values, tx);
      return created;
    },
    { timeout: 15000 }
  );

  revalidatePath("/admin/destinations");
  revalidateTour({ slugs: [tour.slug], regionSlug: tour.destination.regionSlug, listed: true });
  redirect(`/admin/tours/${tour.id}`);
}

export async function updateTour(id: string, raw: TourFormValues): Promise<SaveResult> {
  await assertAdmin();
  const values = tourFormSchema.parse(raw);
  if (await db.tour.findFirst({ where: { slug: values.slug, NOT: { id } }, select: { id: true } })) return SLUG_TAKEN;

  // Snapshot every R2 URL this tour references before the write, so any image/video the
  // admin removed or replaced (cover, gallery, chapter galleries, day photos...) can be
  // deleted from R2 once the save has actually succeeded — never before, so a removal never
  // orphans a still-saved DB pointer if the save itself fails.
  const before = await db.tour.findUnique({
    where: { id },
    include: { chapters: true, hotels: true, itineraryDays: true, destination: { select: { regionSlug: true } } },
  });

  await db.$transaction(
    async (tx) => {
      await tx.tour.update({ where: { id }, data: tourData(values) });
      await syncChildren(id, values, tx);
    },
    { timeout: 15000 }
  );

  if (before) await cleanupOrphanedR2Urls(extractR2Urls(before), extractR2Urls(values));

  revalidatePath("/admin/destinations");
  if (before) {
    revalidateTour({ slugs: [before.slug, values.slug], regionSlug: before.destination.regionSlug, listed: before.hidden !== values.hidden });
  }
}

export async function deleteTour(id: string) {
  await assertAdmin();
  await removeTours([id]);
}

const TOUR_CHANGES = {
  show: { field: "hidden", value: false },
  hide: { field: "hidden", value: true },
  feature: { field: "featured", value: true },
  unfeature: { field: "featured", value: false },
} as const;

export type TourBulkAction = keyof typeof TOUR_CHANGES | "delete";

/** Several trips at once. Only the trips an action really changes are written and counted. */
export async function bulkTours(ids: string[], action: TourBulkAction): Promise<BulkResult> {
  await assertAdmin();
  if (action === "delete") return { done: await removeTours(ids) };

  const { field, value } = TOUR_CHANGES[action];
  const tours = await db.tour.findMany({
    where: { id: { in: ids }, [field]: !value },
    select: { id: true, slug: true, destination: { select: { regionSlug: true } } },
  });
  await db.tour.updateMany({ where: { id: { in: tours.map((t) => t.id) } }, data: { [field]: value } });

  revalidatePath("/admin/tours");
  for (const t of tours) revalidateTour({ slugs: [t.slug], regionSlug: t.destination.regionSlug, listed: field === "hidden" });
  return { done: tours.length };
}

async function removeTours(ids: string[]) {
  const before = await db.tour.findMany({
    where: { id: { in: ids } },
    include: { chapters: true, hotels: true, itineraryDays: true, destination: { select: { regionSlug: true } } },
  });
  const found = before.map((t) => t.id);

  // See the note on syncChildren above — itineraryDay rows must go before the tour itself
  // since that relation has no cascade rule.
  await db.$transaction([
    db.itineraryDay.deleteMany({ where: { tourId: { in: found } } }),
    db.tour.deleteMany({ where: { id: { in: found } } }),
  ]);

  after(() => cleanupOrphanedR2Urls(extractR2Urls(before), new Set()));

  revalidatePath("/admin/tours");
  revalidatePath("/admin/destinations");
  for (const t of before) revalidateTour({ slugs: [t.slug], regionSlug: t.destination.regionSlug, listed: true });
  return before.length;
}
