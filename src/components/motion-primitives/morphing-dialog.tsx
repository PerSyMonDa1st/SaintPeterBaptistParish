"use client";

import { AnimatePresence, motion, MotionConfig, type Transition } from "motion/react";
import { X } from "lucide-react";
import React, {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

type MorphingDialogContextType = {
  isOpen: boolean;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  uniqueId: string;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
};

const MorphingDialogContext = createContext<MorphingDialogContextType | null>(null);

function useMorphingDialog() {
  const ctx = useContext(MorphingDialogContext);
  if (!ctx) throw new Error("MorphingDialog components must be used inside MorphingDialog");
  return ctx;
}

export function MorphingDialog({
  children,
  transition = { type: "spring", stiffness: 260, damping: 28 },
}: {
  children: ReactNode;
  transition?: Transition;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const uniqueId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  return (
    <MorphingDialogContext.Provider value={{ isOpen, setIsOpen, uniqueId, triggerRef }}>
      <MotionConfig transition={transition}>{children}</MotionConfig>
    </MorphingDialogContext.Provider>
  );
}

export function MorphingDialogTrigger({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const { setIsOpen, isOpen, uniqueId, triggerRef } = useMorphingDialog();

  return (
    <motion.button
      ref={triggerRef}
      layoutId={`dialog-${uniqueId}`}
      type="button"
      onClick={() => setIsOpen((prev) => !prev)}
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      aria-controls={`motion-dialog-content-${uniqueId}`}
      className={cn("relative text-left", className)}
    >
      {children}
    </motion.button>
  );
}

export function MorphingDialogContainer({ children }: { children: ReactNode }) {
  const { isOpen, setIsOpen, uniqueId, triggerRef } = useMorphingDialog();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, setIsOpen, triggerRef]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence initial={false} mode="sync">
      {isOpen && (
        <>
          <motion.div
            key={`backdrop-${uniqueId}`}
            className="fixed inset-0 z-50 bg-ink/55 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              setIsOpen(false);
              triggerRef.current?.focus();
            }}
          />
          <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
            {children}
          </div>
        </>
      )}
    </AnimatePresence>,
    document.body
  );
}

export function MorphingDialogContent({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const { uniqueId } = useMorphingDialog();

  return (
    <motion.div
      id={`motion-dialog-content-${uniqueId}`}
      layoutId={`dialog-${uniqueId}`}
      role="dialog"
      aria-modal="true"
      className={cn(
        "pointer-events-auto relative w-full max-w-xl overflow-hidden rounded-3xl border border-chiseled bg-paper shadow-2xl",
        className
      )}
    >
      {children}
    </motion.div>
  );
}

export function MorphingDialogClose({ className }: { className?: string }) {
  const { setIsOpen, triggerRef } = useMorphingDialog();

  return (
    <button
      type="button"
      aria-label="Close dialog"
      onClick={() => {
        setIsOpen(false);
        triggerRef.current?.focus();
      }}
      className={cn(
        "inline-flex h-9 w-9 items-center justify-center rounded-full border border-chiseled/80 bg-paper/90 text-ink backdrop-blur-sm transition-colors hover:bg-travertine",
        className
      )}
    >
      <X className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
