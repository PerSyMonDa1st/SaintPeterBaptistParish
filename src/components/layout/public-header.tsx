"use client";

import {
  BookOpen,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  Church,
  Menu,
  Radio,
  ScrollText,
  Search,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { ParishEmblem } from "@/components/layout/parish-emblem";
import { useNavigationPending } from "@/components/ui/navigation-progress";
import { Spinner } from "@/components/ui/spinner";
import { localizePath, stripLocalePrefix } from "@/i18n/config";
import { useLocale } from "@/i18n/context";
import { cn } from "@/lib/utils";

type NavDropdownId = "worship" | "community" | "services" | "about";
type TopLevelNavId = NavDropdownId | "contact";

interface NavDropdownItem {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

interface NavDropdownGroup {
  id: NavDropdownId;
  label: string;
  align: "left" | "right";
  items: NavDropdownItem[];
}

export function PublicHeader(props?: { parishName?: string }) {
  void props;
  const pathname = usePathname();
  const { pendingPath } = useNavigationPending();
  const { locale, t } = useLocale();
  const cleanPathname = stripLocalePrefix(pathname || "/").pathname;
  const cleanPendingPath = pendingPath ? stripLocalePrefix(pendingPath).pathname : null;
  const isHome = cleanPathname === "/";

  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<NavDropdownId | null>(null);

  const navRef = useRef<HTMLElement | null>(null);
  const triggerRefs = useRef<Partial<Record<NavDropdownId, HTMLButtonElement | null>>>({});
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const navGroups: NavDropdownGroup[] = useMemo(
    () => [
      {
        id: "worship",
        label: t.common.nav.groups.worship,
        align: "left",
        items: [
          {
            href: "/masses",
            label: t.common.nav.items.masses.label,
            description: t.common.nav.items.masses.description,
            icon: CalendarDays,
          },
          {
            href: "/live",
            label: t.common.nav.items.live.label,
            description: t.common.nav.items.live.description,
            icon: Radio,
          },
        ],
      },
      {
        id: "community",
        label: t.common.nav.groups.community,
        align: "left",
        items: [
          {
            href: "/facilities",
            label: t.common.nav.items.facilities.label,
            description: t.common.nav.items.facilities.description,
            icon: CalendarClock,
          },
          {
            href: "/bulletins",
            label: t.common.nav.items.bulletins.label,
            description: t.common.nav.items.bulletins.description,
            icon: BookOpen,
          },
          {
            href: "/ministries",
            label: t.common.nav.items.ministries.label,
            description: t.common.nav.items.ministries.description,
            icon: Users,
          },
        ],
      },
      {
        id: "services",
        label: t.common.nav.groups.services,
        align: "left",
        items: [
          {
            href: "/sacraments",
            label: t.common.nav.items.sacraments.label,
            description: t.common.nav.items.sacraments.description,
            icon: ScrollText,
          },
          {
            href: "/track",
            label: t.common.nav.items.track.label,
            description: t.common.nav.items.track.description,
            icon: Search,
          },
        ],
      },
      {
        id: "about",
        label: t.common.nav.groups.about,
        align: "right",
        items: [
          {
            href: "/about",
            label: t.common.nav.items.about.label,
            description: t.common.nav.items.about.description,
            icon: Church,
          },
          {
            href: "/priests",
            label: t.common.nav.items.priests.label,
            description: t.common.nav.items.priests.description,
            icon: UserRound,
          },
        ],
      },
    ],
    [t]
  );

  const matchesHref = useCallback(
    (current: string, href: string) =>
      current === href ||
      current.startsWith(`${href}/`) ||
      (href === "/bulletins" && (current === "/blogs" || current.startsWith("/blogs/"))),
    []
  );

  const isActive = useCallback(
    (href: string) => matchesHref(cleanPathname, href),
    [matchesHref, cleanPathname]
  );

  const isPendingLink = useCallback(
    (href: string) =>
      Boolean(cleanPendingPath && matchesHref(cleanPendingPath, href) && !isActive(href)),
    [cleanPendingPath, matchesHref, isActive]
  );

  const findGroupForPath = useCallback(
    (path: string | null): NavDropdownId | null => {
      if (!path) return null;
      const group = navGroups.find((g) => g.items.some((item) => matchesHref(path, item.href)));
      return group?.id ?? null;
    },
    [navGroups, matchesHref]
  );

  const activeGroupId = findGroupForPath(cleanPathname);
  const pendingGroupId = findGroupForPath(cleanPendingPath);

  const activeTopLevelId: TopLevelNavId | null = isActive("/contact")
    ? "contact"
    : activeGroupId;
  const pendingTopLevelId: TopLevelNavId | null =
    cleanPendingPath && matchesHref(cleanPendingPath, "/contact")
      ? "contact"
      : pendingGroupId;
  const effectiveActiveItemId: TopLevelNavId | null = pendingTopLevelId ?? activeTopLevelId;

  const [mobileOpenGroup, setMobileOpenGroup] = useState<NavDropdownId | null>(activeGroupId);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      setOpenMenuId(null);
      closeTimerRef.current = null;
    }, 140);
  }, [clearCloseTimer]);

  useEffect(() => {
    return () => clearCloseTimer();
  }, [clearCloseTimer]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
    setOpenMenuId(null);
    setMobileOpenGroup(activeGroupId);
  }, [pathname, activeGroupId]);

  useEffect(() => {
    if (!openMenuId) return;

    function handlePointerDown(event: PointerEvent) {
      if (navRef.current && !navRef.current.contains(event.target as Node)) {
        clearCloseTimer();
        setOpenMenuId(null);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        clearCloseTimer();
        const currentId = openMenuId;
        setOpenMenuId(null);
        if (currentId) {
          triggerRefs.current[currentId]?.focus();
        }
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenuId, clearCloseTimer]);

  const overHero = isHome && !scrolled && !open;
  const pillTransition = { type: "spring" as const, bounce: 0.1, duration: 0.16 };

  return (
    <header
      className={cn(
        "z-40 w-full transition-colors duration-300",
        isHome ? "fixed inset-x-0 top-0" : "sticky top-0",
        overHero
          ? "border-b border-walnut-ink/10 bg-transparent text-walnut-ink"
          : "border-b border-chiseled bg-paper text-ink shadow-xs"
      )}
    >
      {overHero && (
        <div
          aria-hidden="true"
          className="header-hero-scrim pointer-events-none absolute inset-x-0 top-0 -z-10 h-28"
        />
      )}

      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-5 py-3 sm:px-8">
        <Link
          href={localizePath("/", locale)}
          className={cn(
            "group flex shrink-0 items-center gap-3 transition-opacity hover:opacity-90",
            overHero ? "text-walnut-ink" : "text-umber"
          )}
        >
          <ParishEmblem
            priority
            className="h-9 w-9 shrink-0 transition-transform duration-300 group-hover:scale-105 sm:h-10 sm:w-10"
          />
          <span
            className={cn(
              "whitespace-nowrap font-serif text-lg font-medium leading-none tracking-normal [font-optical-sizing:auto] [font-variant-ligatures:none] sm:text-xl",
              overHero ? "text-walnut-ink" : "text-ink"
            )}
          >
            {t.common.siteName}
          </span>
        </Link>

        <nav
          ref={navRef}
          aria-label={t.common.nav.primaryAriaLabel}
          className="hidden items-center gap-1 lg:flex"
        >
          {navGroups.map((group) => {
            const isOpen = openMenuId === group.id;
            const isActiveGroup = effectiveActiveItemId === group.id;
            const isPendingGroup = pendingGroupId === group.id && activeGroupId !== group.id;
            const panelId = `public-nav-menu-${group.id}`;

            return (
              <div
                key={group.id}
                className="relative"
                onPointerEnter={() => {
                  clearCloseTimer();
                  setOpenMenuId(group.id);
                }}
                onPointerLeave={scheduleClose}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                    setOpenMenuId((prev) => (prev === group.id ? null : prev));
                  }
                }}
              >
                <button
                  ref={(el) => {
                    triggerRefs.current[group.id] = el;
                  }}
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => {
                    clearCloseTimer();
                    setOpenMenuId((prev) => (prev === group.id ? null : group.id));
                  }}
                  className={cn(
                    "relative inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-2 text-[13px] font-medium tracking-[0.01em] transition-colors duration-200 xl:px-3.5",
                    overHero
                      ? isActiveGroup || isOpen
                        ? "text-walnut-ink"
                        : "text-walnut-ink/90 hover:text-walnut-ink"
                      : isActiveGroup || isOpen
                        ? "text-umber"
                        : "text-muted-stone hover:text-ink"
                  )}
                >
                  <AnimatePresence initial={false}>
                    {isActiveGroup && (
                      <motion.div
                        layoutId="public-nav-active-pill"
                        className={cn(
                          "pointer-events-none absolute inset-0 rounded-md",
                          overHero ? "bg-walnut-ink/16" : "bg-travertine"
                        )}
                        transition={pillTransition}
                        initial={{ opacity: 1 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                      />
                    )}
                  </AnimatePresence>
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    {isPendingGroup && <Spinner className="h-3 w-3 shrink-0" />}
                    <span>{group.label}</span>
                    <ChevronDown
                      className={cn(
                        "h-3.5 w-3.5 opacity-75 transition-transform duration-150",
                        isOpen && "rotate-180"
                      )}
                      aria-hidden="true"
                    />
                  </span>
                </button>

                <div
                  id={panelId}
                  aria-hidden={!isOpen}
                  onPointerEnter={clearCloseTimer}
                  className={cn(
                    "absolute top-full z-50 mt-2 w-72 rounded-xl border border-chiseled bg-paper p-2 text-ink shadow-lg transition-all duration-150",
                    group.align === "right" ? "right-0" : "left-0",
                    isOpen
                      ? "pointer-events-auto visible translate-y-0 opacity-100"
                      : "pointer-events-none invisible -translate-y-1.5 opacity-0"
                  )}
                >
                  <div className="flex flex-col gap-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = isActive(item.href);
                      const pending = isPendingLink(item.href);
                      return (
                        <Link
                          key={item.href}
                          href={localizePath(item.href, locale)}
                          prefetch={true}
                          tabIndex={isOpen ? 0 : -1}
                          aria-current={active ? "page" : undefined}
                          onClick={() => {
                            clearCloseTimer();
                            setOpenMenuId(null);
                          }}
                          className={cn(
                            "group/item flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors duration-150",
                            active
                              ? "bg-travertine/75 text-umber"
                              : "text-ink hover:bg-travertine/55 hover:text-umber"
                          )}
                        >
                          <span
                            className={cn(
                              "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors",
                              active
                                ? "border-chiseled bg-paper text-umber"
                                : "border-parchment bg-limestone text-muted-stone group-hover/item:border-chiseled group-hover/item:text-umber"
                            )}
                          >
                            {pending ? (
                              <Spinner className="h-3.5 w-3.5 text-umber" />
                            ) : (
                              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2 text-[13px] font-semibold leading-snug">
                              <span>{item.label}</span>
                              {active && (
                                <span
                                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-brass"
                                  aria-hidden="true"
                                />
                              )}
                            </span>
                            <span className="mt-0.5 block text-xs leading-snug text-muted-stone">
                              {item.description}
                            </span>
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}

          <div className="relative">
            <Link
              href={localizePath("/contact", locale)}
              prefetch={true}
              aria-current={isActive("/contact") ? "page" : undefined}
              onPointerEnter={() => {
                clearCloseTimer();
                setOpenMenuId(null);
              }}
              className={cn(
                "relative inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-2 text-[13px] font-medium tracking-[0.01em] transition-colors duration-200 xl:px-3.5",
                overHero
                  ? effectiveActiveItemId === "contact"
                    ? "text-walnut-ink"
                    : "text-walnut-ink/90 hover:text-walnut-ink"
                  : effectiveActiveItemId === "contact"
                    ? "text-umber"
                    : "text-muted-stone hover:text-ink"
              )}
            >
              <AnimatePresence initial={false}>
                {effectiveActiveItemId === "contact" && (
                  <motion.div
                    layoutId="public-nav-active-pill"
                    className={cn(
                      "pointer-events-none absolute inset-0 rounded-md",
                      overHero ? "bg-walnut-ink/16" : "bg-travertine"
                    )}
                    transition={pillTransition}
                    initial={{ opacity: 1 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                  />
                )}
              </AnimatePresence>
              <span className="relative z-10 inline-flex items-center gap-1.5">
                {isPendingLink("/contact") && <Spinner className="h-3 w-3 shrink-0" />}
                <span>{t.common.nav.contact}</span>
              </span>
            </Link>
          </div>
        </nav>

        <div className="flex shrink-0 items-center gap-2.5">
          <LanguageSwitcher variant="desktop" overHero={overHero} />

          <Link
            href={localizePath("/give", locale)}
            prefetch={true}
            className={cn(
              "hidden items-center gap-1.5 whitespace-nowrap rounded-md border px-3.5 py-1.5 text-xs font-medium tracking-[0.01em] transition-colors duration-200 lg:inline-flex",
              overHero
                ? "border-walnut-ink/45 bg-ink/50 text-walnut-ink hover:border-walnut-ink/80 hover:bg-walnut-ink/15"
                : isActive("/give") || isPendingLink("/give")
                  ? "border-umber bg-umber text-walnut-ink"
                  : "border-chiseled bg-limestone text-umber hover:border-umber hover:bg-travertine"
            )}
          >
            {isPendingLink("/give") && <Spinner className="h-3 w-3 shrink-0" />}
            <span>{t.common.nav.donate}</span>
          </Link>

          <button
            type="button"
            aria-expanded={open}
            aria-controls="public-mobile-menu"
            onClick={() => setOpen((prev) => !prev)}
            className={cn(
              "inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md border px-3.5 py-1.5 text-xs font-semibold transition-colors lg:hidden",
              overHero
                ? "border-walnut-ink/25 bg-ink/80 text-walnut-ink hover:bg-ink"
                : "border-chiseled bg-paper text-ink hover:bg-travertine"
            )}
          >
            <span>{open ? t.common.nav.close : t.common.nav.menu}</span>
            {open ? (
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Menu className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            id="public-mobile-menu"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="max-h-[calc(100dvh-4.25rem)] overflow-y-auto border-t border-chiseled bg-paper px-5 pb-6 pt-3 text-ink shadow-xl lg:hidden"
          >
            <nav aria-label={t.common.nav.mobileAriaLabel} className="mx-auto flex max-w-6xl flex-col">
              <Link
                href={localizePath("/", locale)}
                onClick={() => setOpen(false)}
                aria-current={cleanPathname === "/" ? "page" : undefined}
                className={cn(
                  "flex items-center justify-between border-b border-parchment py-3.5 font-serif text-lg transition-colors",
                  cleanPathname === "/" || (cleanPendingPath === "/" && cleanPathname !== "/")
                    ? "font-medium text-umber"
                    : "text-ink hover:text-umber"
                )}
              >
                <span className="inline-flex items-center gap-2">
                  {cleanPendingPath === "/" && cleanPathname !== "/" && (
                    <Spinner className="h-3.5 w-3.5 text-umber" />
                  )}
                  <span>{t.common.nav.home}</span>
                </span>
                {cleanPathname === "/" && (
                  <span className="h-1.5 w-1.5 rounded-full bg-brass" aria-hidden="true" />
                )}
              </Link>

              {navGroups.map((group) => {
                const isExpanded = mobileOpenGroup === group.id;
                const isActiveGroup = activeGroupId === group.id;
                const isPendingGroup = pendingGroupId === group.id && !isActiveGroup;
                const sectionId = `public-mobile-group-${group.id}`;

                return (
                  <div key={group.id} className="border-b border-parchment">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-controls={sectionId}
                      onClick={() =>
                        setMobileOpenGroup((prev) => (prev === group.id ? null : group.id))
                      }
                      className={cn(
                        "flex w-full items-center justify-between py-3.5 font-serif text-lg transition-colors",
                        isActiveGroup || isPendingGroup
                          ? "font-medium text-umber"
                          : "text-ink hover:text-umber"
                      )}
                    >
                      <span className="inline-flex items-center gap-2">
                        {isPendingGroup && <Spinner className="h-3.5 w-3.5 text-umber" />}
                        <span>{group.label}</span>
                        {isActiveGroup && (
                          <span className="h-1.5 w-1.5 rounded-full bg-brass" aria-hidden="true" />
                        )}
                      </span>
                      <ChevronDown
                        className={cn(
                          "h-4 w-4 text-muted-stone transition-transform duration-150",
                          isExpanded && "rotate-180 text-umber"
                        )}
                        aria-hidden="true"
                      />
                    </button>

                    <AnimatePresence initial={false}>
                      {isExpanded && (
                        <motion.div
                          id={sectionId}
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                          className="overflow-hidden"
                        >
                          <div className="flex flex-col gap-1 pb-3 pl-2">
                            {group.items.map((item) => {
                              const Icon = item.icon;
                              const active = isActive(item.href);
                              const pending = isPendingLink(item.href);
                              return (
                                <Link
                                  key={item.href}
                                  href={localizePath(item.href, locale)}
                                  onClick={() => setOpen(false)}
                                  aria-current={active ? "page" : undefined}
                                  className={cn(
                                    "flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors",
                                    active
                                      ? "bg-travertine/75 text-umber"
                                      : "text-ink hover:bg-travertine/50 hover:text-umber"
                                  )}
                                >
                                  <span
                                    className={cn(
                                      "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border",
                                      active
                                        ? "border-chiseled bg-paper text-umber"
                                        : "border-parchment bg-limestone text-muted-stone"
                                    )}
                                  >
                                    {pending ? (
                                      <Spinner className="h-3.5 w-3.5 text-umber" />
                                    ) : (
                                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                                    )}
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="flex items-center justify-between gap-2 text-sm font-medium leading-snug">
                                      <span>{item.label}</span>
                                      {active && (
                                        <span
                                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-brass"
                                          aria-hidden="true"
                                        />
                                      )}
                                    </span>
                                    <span className="mt-0.5 block text-xs leading-snug text-muted-stone">
                                      {item.description}
                                    </span>
                                  </span>
                                </Link>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}

              <Link
                href={localizePath("/contact", locale)}
                onClick={() => setOpen(false)}
                aria-current={isActive("/contact") ? "page" : undefined}
                className={cn(
                  "flex items-center justify-between border-b border-parchment py-3.5 font-serif text-lg transition-colors",
                  isActive("/contact") || isPendingLink("/contact")
                    ? "font-medium text-umber"
                    : "text-ink hover:text-umber"
                )}
              >
                <span className="inline-flex items-center gap-2">
                  {isPendingLink("/contact") && <Spinner className="h-3.5 w-3.5 text-umber" />}
                  <span>{t.common.nav.contact}</span>
                </span>
                {isActive("/contact") && (
                  <span className="h-1.5 w-1.5 rounded-full bg-brass" aria-hidden="true" />
                )}
              </Link>

              <LanguageSwitcher
                variant="mobile"
                onSelectLocale={() => setOpen(false)}
              />

              <div className="mt-5 grid grid-cols-2 gap-2.5">
                <Link
                  href={localizePath("/live", locale)}
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-umber px-4 py-3 text-xs font-semibold text-walnut-ink"
                >
                  {isPendingLink("/live") && <Spinner className="h-3.5 w-3.5" />}
                  <span>{t.common.nav.watchLiveMass}</span>
                </Link>
                <Link
                  href={localizePath("/give", locale)}
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-chiseled bg-limestone px-4 py-3 text-xs font-semibold text-umber"
                >
                  {isPendingLink("/give") && <Spinner className="h-3.5 w-3.5 text-umber" />}
                  <span>{t.common.nav.donateOnline}</span>
                </Link>
              </div>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
