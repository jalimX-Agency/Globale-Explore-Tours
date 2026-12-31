"use server";

import { revalidatePath } from "next/cache";
import { revalidateRegions } from "@/lib/revalidateSite";
import { assertAdmin } from "@/lib/admin-auth";
import { db } from "@/lib/db";
import { extractR2Urls, cleanupOrphanedR2Urls } from "@/lib/r2";
import { regionFormSchema, type RegionFormValues } from "./schema";

// Regions are a fixed set of 11 (one per continent grouping) seeded alongside the first
// destination in each — there's no "create" or "delete" here, only editing the page
// content (hero image/video, heading, intro copy) for an existing one.
export async function updateRegion(id: string, raw: RegionFormValues) {
  await assertAdmin();
  const values = regionFormSchema.parse(raw);

  const before = await db.region.findUnique({ where: { id } });

  await db.region.update({ where: { id }, data: values });

  if (before) await cleanupOrphanedR2Urls(extractR2Urls(before), extractR2Urls(values));

  revalidatePath("/admin/regions");
  revalidateRegions();
}
