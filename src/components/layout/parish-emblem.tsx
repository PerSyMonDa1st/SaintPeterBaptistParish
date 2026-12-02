import React from "react";

/** Minimal Franciscan Tau cross framed inside an architectural bell-arch. */
export function ParishEmblem({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M6 31V15C6 8.373 11.373 3 18 3C24.627 3 30 8.373 30 15V31"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M11 14.5H25M18 14.5V27"
        stroke="#9E6E2B"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M4.5 31H31.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
