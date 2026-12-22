"use server";

import { revalidatePath } from "next/cache";
import { revalidateBlogPosts } from "@/lib/revalidateSite";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions, isCrmOnly } from "@/lib/auth";
import { db } from "@/lib/db";
import { SLUG_TAKEN, type SaveResult } from "@/components/admin/editor/save-result";
import { extractR2Urls, cleanupOrphanedR2Urls } from "@/lib/r2";
import { blogPostFormSchema, type BlogPostFormValues } from "./schema";

async function assertAdmin() {
  const session = await getServerSession(authOptions);
  if (!session || isCrmOnly(session)) throw new Error("Unauthorized");
}

export async function createBlogPost(raw: BlogPostFormValues): Promise<SaveResult> {
  await assertAdmin();
  const values = blogPostFormSchema.parse(raw);
  if (await db.blogPost.findFirst({ where: { slug: values.slug }, select: { id: true } })) return SLUG_TAKEN;
  const post = await db.blogPost.create({ data: values });
  revalidatePath("/admin/blog");
  await revalidateBlogPosts(post);
  redirect(`/admin/blog/${post.id}`);
}

export async function updateBlogPost(id: string, raw: BlogPostFormValues): Promise<SaveResult> {
  await assertAdmin();
  const values = blogPostFormSchema.parse(raw);
  if (await db.blogPost.findFirst({ where: { slug: values.slug, NOT: { id } }, select: { id: true } })) return SLUG_TAKEN;

  const before = await db.blogPost.findUnique({ where: { id } });

  await db.blogPost.update({ where: { id }, data: values });

  if (before) await cleanupOrphanedR2Urls(extractR2Urls(before), extractR2Urls(values));

  revalidatePath("/admin/blog");
  await revalidateBlogPosts(...(before ? [before] : []), values);
}

export async function deleteBlogPost(id: string) {
  await assertAdmin();
  const before = await db.blogPost.findUnique({ where: { id } });

  await db.blogPost.delete({ where: { id } });

  if (before) await cleanupOrphanedR2Urls(extractR2Urls(before), new Set());

  revalidatePath("/admin/blog");
  if (before) await revalidateBlogPosts(before);
}
