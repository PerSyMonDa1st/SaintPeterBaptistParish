"use client";

import { usePathname, useSearchParams } from "next/navigation";
import React, {
  Suspense,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

interface NavigationProgressContextValue {
  isNavigating: boolean;
  pendingPath: string | null;
  startNavigation: (href: string) => void;
}

const DEFAULT_NAV_CTX: NavigationProgressContextValue = {
  isNavigating: false,
  pendingPath: null,
  startNavigation: () => {},
};

const NavigationProgressContext =
  createContext<NavigationProgressContextValue>(DEFAULT_NAV_CTX);

function RouteSettlementWatcher({ onSettled }: { onSettled: () => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchKey = searchParams?.toString() ?? "";

  useEffect(() => {
    onSettled();
  }, [pathname, searchKey, onSettled]);

  return null;
}

export function NavigationProgressProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isNavigating, setIsNavigating] = useState(false);
  const [pendingPath, setPendingPath] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);

  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const isFirstSettlementRef = useRef(true);

  const clearTimers = useCallback(() => {
    for (const t of timersRef.current) clearTimeout(t);
    timersRef.current = [];
  }, []);

  const finishNavigation = useCallback(() => {
    if (isFirstSettlementRef.current) {
      isFirstSettlementRef.current = false;
      return;
    }
    clearTimers();
    setPendingPath(null);
    setIsNavigating(false);
    setProgress(100);
    const hideTimer = setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 200);
    timersRef.current.push(hideTimer);
  }, [clearTimers]);

  const startNavigation = useCallback(
    (href: string) => {
      if (typeof window === "undefined") return;
      let targetUrl: URL;
      try {
        targetUrl = new URL(href, window.location.href);
      } catch {
        return;
      }
      if (targetUrl.origin !== window.location.origin) return;
      if (
        targetUrl.pathname === window.location.pathname &&
        targetUrl.search === window.location.search
      ) {
        return;
      }

      clearTimers();
      setPendingPath(targetUrl.pathname);
      setIsNavigating(true);
      setVisible(true);
      setProgress(25);

      const t1 = setTimeout(() => setProgress(70), 120);
      const t2 = setTimeout(() => setProgress(88), 550);
      const safety = setTimeout(() => {
        setPendingPath(null);
        setIsNavigating(false);
        setVisible(false);
        setProgress(0);
      }, 10_000);
      timersRef.current.push(t1, t2, safety);
    },
    [clearTimers]
  );

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const target = e.target as Element | null;
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.hasAttribute("download")) return;
      const targetAttr = anchor.getAttribute("target");
      if (targetAttr && targetAttr !== "_self") return;

      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#")) return;
      const lower = rawHref.trim().toLowerCase();
      if (lower.startsWith("mailto:") || lower.startsWith("tel:") || lower.startsWith("javascript:")) {
        return;
      }

      startNavigation(rawHref);
    };

    document.addEventListener("click", handleClick, true);
    return () => {
      document.removeEventListener("click", handleClick, true);
      clearTimers();
    };
  }, [startNavigation, clearTimers]);

  const value = useMemo<NavigationProgressContextValue>(
    () => ({
      isNavigating,
      pendingPath,
      startNavigation,
    }),
    [isNavigating, pendingPath, startNavigation]
  );

  return (
    <NavigationProgressContext.Provider value={value}>
      <Suspense fallback={null}>
        <RouteSettlementWatcher onSettled={finishNavigation} />
      </Suspense>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-[3px]"
      >
        <div
          className="h-full bg-gradient-to-r from-brass via-brass-soft to-umber transition-[width,opacity] duration-200 ease-out"
          style={{
            width: `${progress}%`,
            opacity: visible ? 1 : 0,
          }}
        />
      </div>
      {children}
    </NavigationProgressContext.Provider>
  );
}

export function useNavigationPending(): NavigationProgressContextValue {
  return useContext(NavigationProgressContext);
}
