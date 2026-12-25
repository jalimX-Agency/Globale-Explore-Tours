"use client";

import Link from "next/link";
import Image from "next/image";
import { Suspense, use, useState } from "react";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  LayoutDashboard,
  MapPin,
  Globe2,
  LogOut,
  Newspaper,
  Quote,
  CalendarCheck,
  Mail,
  Compass,
  Route,
  PanelLeftClose,
  PanelLeftOpen,
  Users,
  Columns3,
  FileText,
  Luggage,
  ChevronDown,
  Menu,
  X,
  PenLine,
} from "lucide-react";
import type { InboxCounts, NoticeList } from "@/lib/crm-types";
import { cn } from "@/lib/utils";
import { NoticeBell } from "@/components/admin/notices/notice-bell";
import { Button } from "@/components/admin/ui/button";

const SIDEBAR_COLLAPSED_COOKIE = "admin-sidebar-collapsed";

// Monochrome icons: colour in the sidebar is reserved for the active marker (brand red).
const CONTENT_NAV_ITEMS = [
  { href: "/admin/site", label: "Aperçu du site", icon: LayoutDashboard, exact: true },
  { href: "/admin/regions", label: "Régions", icon: Globe2, exact: false },
  { href: "/admin/destinations", label: "Destinations", icon: MapPin, exact: false },
  { href: "/admin/tours", label: "Voyages", icon: Route, exact: false },
  { href: "/admin/experiences", label: "Expériences", icon: Compass, exact: false },
  { href: "/admin/blog", label: "Blog", icon: Newspaper, exact: false },
  { href: "/admin/testimonials", label: "Témoignages", icon: Quote, exact: false },
];

const CRM_NAV_ITEMS = [
  { href: "/admin/crm", label: "Vue d'ensemble", icon: LayoutDashboard, exact: true },
  { href: "/admin/crm/pipeline", label: "Pipeline", icon: Columns3, exact: false },
  { href: "/admin/crm/prospects", label: "Prospects & clients", icon: Users, exact: false },
  { href: "/admin/crm/devis", label: "Devis", icon: FileText, exact: false },
  { href: "/admin/crm/dossiers", label: "Dossiers de voyage", icon: Luggage, exact: false },
];

// What visitors send from the website: for the direction, not for apporteurs.
const SITE_INBOX_ITEMS: NavItem[] = [
  { href: "/admin/crm/demandes", label: "Demandes", icon: CalendarCheck, exact: false, count: "requests" },
  { href: "/admin/crm/messages", label: "Messages", icon: Mail, exact: false, count: "messages" },
];

// The administrators' own settings.
const SETTINGS_ITEMS: NavItem[] = [{ href: "/admin/crm/modeles", label: "Modèles d'emails", icon: PenLine, exact: false }];

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact: boolean;
  count?: keyof InboxCounts;
};

const COUNT_LABEL = { requests: "à traiter", messages: "non lus" };

/** How many wait behind a menu entry. Arrives after the page; absent at zero or when the CRM is down. */
function NavCount({ counts, of, collapsed }: { counts: Promise<InboxCounts | null>; of: keyof InboxCounts; collapsed: boolean }) {
  const n = use(counts)?.[of] ?? 0;
  if (n === 0) return null;
  return (
    <span
      className={cn(
        "rounded-full bg-brand-accent-dark font-semibold text-white tabular-nums",
        collapsed ? "absolute top-1 right-2.5 size-2" : "ml-auto min-w-5 px-1.5 text-center text-[11px] leading-5",
      )}
    >
      {!collapsed && <span aria-hidden>{n > 99 ? "99+" : n}</span>}
      <span className="sr-only">{n} {COUNT_LABEL[of]}</span>
    </span>
  );
}

function NavLink({ item, pathname, collapsed, inbox }: { item: NavItem; pathname: string; collapsed: boolean; inbox?: Promise<InboxCounts | null> }) {
  const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      title={collapsed ? item.label : undefined}
      className={cn(
        "relative flex h-11 items-center gap-2.5 rounded-md px-2.5 text-[13px] transition-colors lg:h-9",
        collapsed && "justify-center px-0",
        active
          ? "bg-white/10 font-semibold text-white"
          : "text-white/65 hover:bg-white/[0.06] hover:text-white"
      )}
    >
      {active && !collapsed && (
        <span className="absolute top-1.5 bottom-1.5 -left-3 w-[3px] rounded-r-full bg-mark" aria-hidden />
      )}
      <Icon className="size-4 shrink-0" strokeWidth={active ? 1.6 : 1.3} aria-hidden />
      {!collapsed && item.label}
      {inbox && item.count && (
        <Suspense fallback={null}>
          <NavCount counts={inbox} of={item.count} collapsed={collapsed} />
        </Suspense>
      )}
    </Link>
  );
}

const SITE_ROUTES = CONTENT_NAV_ITEMS;

function SiteGroup({ collapsed, pathname, alwaysOpen }: { collapsed: boolean; pathname: string; alwaysOpen: boolean }) {
  const onSitePage = SITE_ROUTES.some((i) => (i.exact ? pathname === i.href : pathname.startsWith(i.href)));
  const [manual, setManual] = useState<boolean | null>(null);
  const open = alwaysOpen || (manual ?? onSitePage);
  const siteItem: NavItem = {
    href: "/admin/site",
    label: "Site web public",
    icon: Globe2,
    exact: false,
  };

  // Icon-only sidebar: one entry that leads to the website overview.
  if (collapsed) {
    return <NavLink item={siteItem} pathname={onSitePage ? "/admin/site" : pathname} collapsed />;
  }

  return (
    <div className="space-y-0.5">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="site-nav-group"
        disabled={alwaysOpen}
        onClick={() => setManual(!open)}
        className="flex h-7 w-full items-center max-lg:h-11 gap-1.5 rounded-md px-2.5 text-[11px] font-medium tracking-wider text-white/40 uppercase hover:text-white/70 disabled:cursor-default disabled:hover:text-white/40"
      >
        <span className="flex-1 text-left">Site web public</span>
        {!alwaysOpen && <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />}
      </button>
      {open && (
        <div id="site-nav-group" className="space-y-0.5">
          {CONTENT_NAV_ITEMS.map((item) => (
            <NavLink key={item.href} item={item} pathname={pathname} collapsed={false} />
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminShell({
  userEmail,
  defaultCollapsed = false,
  canSite = true,
  canCrm = false,
  roleLabel = "Administrateur",
  inbox,
  notices,
  mailbox = null,
  children,
}: {
  userEmail: string;
  defaultCollapsed?: boolean;
  /** Website console sections (regions, tours, blog…). False for CRM-only accounts. */
  canSite?: boolean;
  /** CRM section (needs a Laravel CRM account). */
  canCrm?: boolean;
  roleLabel?: string;
  /** New requests and unread messages, still loading when the page is sent. */
  inbox?: Promise<InboxCounts | null>;
  /** The bell's list, still loading too. */
  notices?: Promise<NoticeList | null>;
  /** Where this person can be written to. */
  mailbox?: string | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  // Initial value comes from a cookie read server-side (see (dashboard)/layout.tsx) — no
  // client effect needed, so there's nothing to mismatch between server and first paint.
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  // Phones and tablets: the sidebar is a drawer. It stores the page it was opened on, so following
  // a link closes it by itself.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const drawer = openedOn === pathname;
  const compact = collapsed && !drawer;

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      document.cookie = `${SIDEBAR_COLLAPSED_COOKIE}=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
      return next;
    });
  }

  const bell = (className?: string) => notices && <NoticeBell notices={notices} mailbox={mailbox} admin={canSite} compact={compact} className={className} />;

  return (
    <div className="flex min-h-screen flex-col bg-background lg:flex-row">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-sidebar-border bg-sidebar px-3 lg:hidden">
        <button
          type="button"
          onClick={() => setOpenedOn(pathname)}
          aria-label="Ouvrir le menu"
          aria-expanded={drawer}
          aria-controls="admin-sidebar"
          className="grid size-10 place-items-center rounded-md text-white outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white"
        >
          <Menu className="size-5" strokeWidth={1.6} aria-hidden />
        </button>
        <Image src="/logo.png" alt="" width={28} height={28} className="size-7 object-contain" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-white">Globale Explore Tours</span>
        {bell()}
      </header>

      {drawer && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setOpenedOn(null)} aria-hidden />}

      <aside
        id="admin-sidebar"
        onKeyDown={(e) => e.key === "Escape" && setOpenedOn(null)}
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[translate,visibility] duration-200 motion-reduce:transition-none",
          "lg:visible lg:sticky lg:top-0 lg:z-auto lg:h-dvh lg:self-start lg:translate-x-0 lg:transition-[width]",
          drawer ? "visible translate-x-0" : "invisible -translate-x-full",
          compact ? "lg:w-16" : "lg:w-60"
        )}
      >
        <div className={cn("flex h-16 items-center gap-2.5 border-b border-sidebar-border", compact ? "justify-center px-2" : "pr-2.5 pl-4")}>
          <Image
            src="/logo.png"
            alt="Globale Explore Tours"
            width={36}
            height={36}
            className="size-9 shrink-0 object-contain"
            priority
          />
          {!compact && (
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-[13px] font-medium text-white">Globale Explore Tours</div>
              <div className="text-xs text-white/50">Administration</div>
            </div>
          )}
          {!compact && bell("max-lg:hidden")}
          {drawer && (
            <button type="button" autoFocus onClick={() => setOpenedOn(null)} aria-label="Fermer le menu" className="ml-auto grid size-9 place-items-center rounded-md text-white/70 hover:bg-white/10 hover:text-white lg:hidden">
              <X className="size-4" aria-hidden />
            </button>
          )}
        </div>

        {compact && notices && <div className="hidden justify-center pt-3 lg:flex">{bell()}</div>}
        <nav className="flex-1 space-y-5 overflow-y-auto p-3" aria-label="Navigation principale">
          {canCrm && (
            <div className="space-y-0.5">
              {!compact && (
                <div className="px-2.5 pb-1 text-[11px] font-medium tracking-wider text-white/40 uppercase">CRM</div>
              )}
              {[...CRM_NAV_ITEMS, ...(canSite ? SITE_INBOX_ITEMS : [])].map((item) => (
                <NavLink key={item.href} item={item} pathname={pathname} collapsed={compact} inbox={inbox} />
              ))}
            </div>
          )}
          {canCrm && canSite && (
            <div className="space-y-0.5">
              {!compact && <div className="px-2.5 pb-1 text-[11px] font-medium tracking-wider text-white/40 uppercase">Réglages</div>}
              {SETTINGS_ITEMS.map((item) => <NavLink key={item.href} item={item} pathname={pathname} collapsed={compact} />)}
            </div>
          )}
          {canSite && (
            <SiteGroup
              collapsed={compact}
              pathname={pathname}
              // Standalone website admins (no CRM) keep the console open; with the CRM as the home screen it folds away.
              alwaysOpen={!canCrm}
            />
          )}
        </nav>

        <div className="border-t border-sidebar-border p-3">
          <Link
            href="/admin/profil"
            aria-label="Mon profil"
            aria-current={pathname === "/admin/profil" ? "page" : undefined}
            className={cn("flex items-center gap-2.5 rounded-lg px-1 py-1.5 outline-none hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-white/60 aria-[current=page]:bg-white/10", compact && "justify-center")}
          >
            <span
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-medium text-white"
              title={compact ? userEmail : undefined}
            >
              {userEmail.slice(0, 2).toUpperCase()}
            </span>
            {!compact && (
              <div className="min-w-0 flex-1 leading-tight">
                <div className="truncate text-xs font-medium text-white">{userEmail}</div>
                <div className="mt-0.5 truncate text-xs text-white/50" title={roleLabel}>{roleLabel}</div>
              </div>
            )}
          </Link>
          <Button
            variant="ghost"
            size="sm"
            className={cn("mt-2 w-full max-lg:h-10 justify-center bg-white/[0.06] text-white hover:bg-white/10 hover:text-white", compact && "px-0")}
            title={compact ? "Déconnexion" : undefined}
            onClick={() => signOut({ callbackUrl: "/admin/login" })}
          >
            <LogOut className="size-3.5" />
            {!compact && "Déconnexion"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-1 hidden w-full justify-center text-white/50 hover:bg-white/[0.06] hover:text-white lg:flex"
            title={collapsed ? "Développer le menu" : "Réduire le menu"}
            onClick={toggleCollapsed}
          >
            {collapsed ? <PanelLeftOpen className="size-3.5" /> : <PanelLeftClose className="size-3.5" />}
            {!collapsed && "Réduire le menu"}
          </Button>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 lg:px-8 lg:py-6">{children}</div>
      </main>
    </div>
  );
}
