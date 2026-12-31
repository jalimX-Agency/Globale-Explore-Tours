"use server";

import { revalidatePath } from "next/cache";
import { revalidateTestimonials } from "@/lib/revalidateSite";
import { assertAdmin } from "@/lib/admin-auth";
import { db } from "@/lib/db";
import type { BulkResult } from "@/components/admin/bulk";
import { testimonialFormSchema, type TestimonialFormValues } from "./schema";

// No redirect() here — testimonials are managed entirely from a dialog on the list page,
// not a separate route, so the client just closes the dialog and refreshes on success.
export async function createTestimonial(raw: TestimonialFormValues) {
  await assertAdmin();
  const values = testimonialFormSchema.parse(raw);
  const testimonial = await db.testimonial.create({ data: values });
  revalidatePath("/admin/testimonials");
  revalidateTestimonials();
  return testimonial;
}

export async function updateTestimonial(id: string, raw: TestimonialFormValues) {
  await assertAdmin();
  const values = testimonialFormSchema.parse(raw);
  await db.testimonial.update({ where: { id }, data: values });
  revalidatePath("/admin/testimonials");
  revalidateTestimonials();
}

export async function deleteTestimonial(id: string) {
  await assertAdmin();
  await db.testimonial.delete({ where: { id } });
  revalidatePath("/admin/testimonials");
  revalidateTestimonials();
}

export async function bulkDeleteTestimonials(ids: string[]): Promise<BulkResult> {
  await assertAdmin();
  const { count } = await db.testimonial.deleteMany({ where: { id: { in: ids } } });
  revalidatePath("/admin/testimonials");
  revalidateTestimonials();
  return { done: count };
}
