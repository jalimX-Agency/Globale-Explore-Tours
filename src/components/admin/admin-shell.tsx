"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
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
  ChevronDown,
} from "lucide-react";
import { cn } from "@/lib/utils";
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

const ACTIVITY_NAV_ITEMS = [
  { href: "/admin/demandes", label: "Demandes", icon: CalendarCheck, exact: false },
  { href: "/admin/messages", label: "Messages", icon: Mail, exact: false },
];

const CRM_NAV_ITEMS = [
  { href: "/admin/crm", label: "Vue d'ensemble", icon: LayoutDashboard, exact: true },
  { href: "/admin/crm/pipeline", label: "Pipeline", icon: Columns3, exact: false },
  { href: "/admin/crm/prospects", label: "Prospects & clients", icon: Users, exact: false },
];

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact: boolean;
};

function NavLink({ item, pathname, collapsed }: { item: NavItem; pathname: string; collapsed: boolean }) {
  const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      title={collapsed ? item.label : undefined}
      className={cn(
        "relative flex h-9 items-center gap-2.5 rounded-[2px] px-2.5 text-[13px] transition-colors",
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
    </Link>
  );
}

const SITE_ROUTES = [...CONTENT_NAV_ITEMS, ...ACTIVITY_NAV_ITEMS];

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
        className="flex h-7 w-full items-center gap-1.5 rounded-md px-2.5 text-[11px] font-medium tracking-wider text-white/40 uppercase hover:text-white/70 disabled:cursor-default disabled:hover:text-white/40"
      >
        <span className="flex-1 text-left">Site web public</span>
        {!alwaysOpen && <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />}
      </button>
      {open && (
        <div id="site-nav-group" className="space-y-0.5">
          {CONTENT_NAV_ITEMS.map((item) => (
            <NavLink key={item.href} item={item} pathname={pathname} collapsed={false} />
          ))}
          <div className="px-2.5 pt-3 pb-1 text-[11px] font-medium tracking-wider text-white/40 uppercase">Activité du site</div>
          {ACTIVITY_NAV_ITEMS.map((item) => (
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
  children,
}: {
  userEmail: string;
  defaultCollapsed?: boolean;
  /** Website console sections (regions, tours, blog…). False for CRM-only accounts. */
  canSite?: boolean;
  /** CRM section (needs a Laravel CRM account). */
  canCrm?: boolean;
  roleLabel?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  // Initial value comes from a cookie read server-side (see (dashboard)/layout.tsx) — no
  // client effect needed, so there's nothing to mismatch between server and first paint.
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      document.cookie = `${SIDEBAR_COLLAPSED_COOKIE}=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
      return next;
    });
  }

  return (
    <div className="flex min-h-screen bg-background">
      <aside
        className={cn(
          "flex shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-150",
          collapsed ? "w-16" : "w-60"
        )}
      >
        <div className={cn("flex h-16 items-center gap-2.5 border-b border-sidebar-border", collapsed ? "justify-center px-2" : "px-5")}>
          <Image
            src="/logo.png"
            alt="Globale Explore Tours"
            width={36}
            height={36}
            className="size-9 shrink-0 object-contain"
            priority
          />
          {!collapsed && (
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-medium text-white">Globale Explore Tours</div>
              <div className="text-xs text-white/50">Administration</div>
            </div>
          )}
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto p-3" aria-label="Navigation principale">
          {canCrm && (
            <div className="space-y-0.5">
              {!collapsed && (
                <div className="px-2.5 pb-1 text-[11px] font-medium tracking-wider text-white/40 uppercase">CRM</div>
              )}
              {CRM_NAV_ITEMS.map((item) => (
                <NavLink key={item.href} item={item} pathname={pathname} collapsed={collapsed} />
              ))}
            </div>
          )}
          {canSite && (
            <SiteGroup
              collapsed={collapsed}
              pathname={pathname}
              // Standalone website admins (no CRM) keep the console open; with the CRM as the home screen it folds away.
              alwaysOpen={!canCrm}
            />
          )}
        </nav>

        <div className="border-t border-sidebar-border p-3">
          <div className={cn("flex items-center gap-2.5 rounded-lg px-1 py-1.5", collapsed && "justify-center")}>
            <span
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-medium text-white text-foreground"
              title={collapsed ? userEmail : undefined}
            >
              {userEmail.slice(0, 2).toUpperCase()}
            </span>
            {!collapsed && (
              <div className="min-w-0 flex-1 leading-tight">
                <div className="truncate text-xs font-medium text-white">{userEmail}</div>
                <div className="text-xs text-white/50">{roleLabel}</div>
              </div>
            )}
          </div>
          <Button
            variant="ghost"
            size="sm"
            className={cn("mt-2 w-full justify-center bg-white/[0.06] text-white hover:bg-white/10 hover:text-white", collapsed && "px-0")}
            title={collapsed ? "Déconnexion" : undefined}
            onClick={() => signOut({ callbackUrl: "/admin/login" })}
          >
            <LogOut className="size-3.5" />
            {!collapsed && "Déconnexion"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-1 w-full justify-center text-white/50 hover:bg-white/[0.06] hover:text-white"
            title={collapsed ? "Développer le menu" : "Réduire le menu"}
            onClick={toggleCollapsed}
          >
            {collapsed ? <PanelLeftOpen className="size-3.5" /> : <PanelLeftClose className="size-3.5" />}
            {!collapsed && "Réduire le menu"}
          </Button>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-[1400px] px-6 py-6 lg:px-8">{children}</div>
      </main>
    </div>
  );
}
