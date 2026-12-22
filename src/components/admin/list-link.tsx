"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { listHref } from "./list-params";

/** A link to a list that goes back to the page, search and filters the person left it with. */
export function ListLink({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      className={className}
      onClick={(e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const target = listHref(href);
        if (target === href) return;
        e.preventDefault();
        router.push(target);
      }}
    >
      {children}
    </Link>
  );
}
