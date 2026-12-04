"use client";

import { Menu, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { ParishEmblem } from "@/components/layout/parish-emblem";
import { AnimatedBackground } from "@/components/motion-primitives";
import { useNavigationPending } from "@/components/ui/navigation-progress";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n/context";
import { cn } from "@/lib/utils";

export function PublicHeader(props?: { parishName?: string }) {
  void props;
  const pathname = usePathname();
  const { pendingPath } = useNavigationPending();
  const t = useTranslations();
  const isHome = pathname === "/";
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  const navLinks = [
    { href: "/about", label: t.common.nav.about },
    { href: "/priests", label: t.common.nav.priests },
    { href: "/masses", label: t.common.nav.masses },
    { href: "/sacraments", label: t.common.nav.sacraments },
    { href: "/ministries", label: t.common.nav.ministries },
    { href: "/bulletins", label: t.common.nav.bulletins },
    { href: "/contact", label: t.common.nav.contact },
  ];

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const overHero = isHome && !scrolled && !open;

  const matchesHref = (current: string, href: string) =>
    current === href ||
    current.startsWith(`${href}/`) ||
    (href === "/bulletins" && (current === "/blogs" || current.startsWith("/blogs/")));

  const isActive = (href: string) => matchesHref(pathname, href);

  const activeNavHref = navLinks.find((l) => isActive(l.href))?.href ?? "";
  const pendingNavHref = pendingPath
    ? (navLinks.find((l) => matchesHref(pendingPath, l.href))?.href ?? null)
    : null;
  const effectiveNavHref = pendingNavHref ?? activeNavHref;

  const isPendingLink = (href: string) =>
    Boolean(pendingPath && matchesHref(pendingPath, href) && !isActive(href));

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
          href="/"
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
          aria-label={t.common.nav.primaryAriaLabel}
          className="hidden items-center gap-0.5 lg:flex"
        >
          <AnimatedBackground
            value={effectiveNavHref}
            className={cn(
              "rounded-md",
              overHero ? "bg-walnut-ink/16" : "bg-travertine"
            )}
            transition={{ type: "spring", bounce: 0.1, duration: 0.16 }}
          >
            {navLinks.map((link) => {
              const currentActive = isActive(link.href);
              const active = link.href === effectiveNavHref;
              const pending = pendingNavHref === link.href && !currentActive;
              return (
                <Link
                  key={link.href}
                  data-id={link.href}
                  href={link.href}
                  prefetch={true}
                  aria-current={currentActive ? "page" : undefined}
                  className={cn(
                    "whitespace-nowrap rounded-md px-2.5 py-2 text-[13px] font-medium tracking-[0.01em] transition-colors duration-200 xl:px-3",
                    overHero
                      ? active
                        ? "text-walnut-ink"
                        : "text-walnut-ink/90 hover:text-walnut-ink"
                      : active
                        ? "text-umber"
                        : "text-muted-stone hover:text-ink"
                  )}
                >
                  {pending && <Spinner className="h-3 w-3 shrink-0" />}
                  <span>{link.label}</span>
                </Link>
              );
            })}
          </AnimatedBackground>
        </nav>

        <div className="flex shrink-0 items-center gap-2.5">
          <LanguageSwitcher variant="desktop" overHero={overHero} />

          <Link
            href="/admin"
            prefetch={false}
            className={cn(
              "hidden items-center gap-1.5 whitespace-nowrap text-xs font-medium tracking-[0.01em] transition-colors lg:inline-flex",
              overHero
                ? "text-walnut-ink/85 hover:text-walnut-ink"
                : "text-muted-stone hover:text-umber"
            )}
          >
            {isPendingLink("/admin") && <Spinner className="h-3 w-3 shrink-0" />}
            <span>{t.common.nav.staffPortal}</span>
          </Link>

          <Link
            href="/give"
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
            className="border-t border-chiseled bg-paper px-5 pb-6 pt-4 text-ink shadow-xl lg:hidden"
          >
            <nav aria-label={t.common.nav.mobileAriaLabel} className="mx-auto flex max-w-6xl flex-col">
              {[{ href: "/", label: t.common.nav.home }, ...navLinks].map((link) => {
                const active = link.href === "/" ? pathname === "/" : isActive(link.href);
                const pending =
                  link.href === "/"
                    ? pendingPath === "/" && pathname !== "/"
                    : isPendingLink(link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center justify-between border-b border-parchment py-3.5 font-serif text-lg transition-colors",
                      active || pending ? "font-medium text-umber" : "text-ink hover:text-umber"
                    )}
                  >
                    <span className="inline-flex items-center gap-2">
                      {pending && <Spinner className="h-3.5 w-3.5 text-umber" />}
                      <span>{link.label}</span>
                    </span>
                    {active && <span className="h-1.5 w-1.5 rounded-full bg-brass" aria-hidden="true" />}
                  </Link>
                );
              })}

              <LanguageSwitcher
                variant="mobile"
                onSelectLocale={() => setOpen(false)}
              />

              <div className="mt-5 grid grid-cols-2 gap-2.5">
                <Link
                  href="/live"
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-umber px-4 py-3 text-xs font-semibold text-walnut-ink"
                >
                  {isPendingLink("/live") && <Spinner className="h-3.5 w-3.5" />}
                  <span>{t.common.nav.watchLiveMass}</span>
                </Link>
                <Link
                  href="/give"
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-chiseled bg-limestone px-4 py-3 text-xs font-semibold text-umber"
                >
                  {isPendingLink("/give") && <Spinner className="h-3.5 w-3.5 text-umber" />}
                  <span>{t.common.nav.donateOnline}</span>
                </Link>
              </div>
              <Link
                href="/admin"
                prefetch={false}
                onClick={() => setOpen(false)}
                className="mt-3 inline-flex items-center justify-center gap-1.5 text-center text-xs font-medium text-muted-stone transition-colors hover:text-umber"
              >
                {isPendingLink("/admin") && <Spinner className="h-3 w-3 text-umber" />}
                <span>{t.common.nav.staffPortal}</span>
              </Link>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
