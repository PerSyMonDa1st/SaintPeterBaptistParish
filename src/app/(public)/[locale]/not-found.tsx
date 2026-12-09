"use client";

import { NotFoundCard } from "@/components/layout/not-found-card";
import { useLocale } from "@/i18n/context";

export default function LocaleNotFound() {
  const { locale } = useLocale();
  return <NotFoundCard localeOverride={locale} />;
}
