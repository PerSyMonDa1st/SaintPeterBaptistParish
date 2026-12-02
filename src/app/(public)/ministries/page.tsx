import { and, asc, count, eq } from "drizzle-orm";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import {
  MinistriesDirectory,
  type PublicMinistryItem,
} from "@/components/ministries/ministries-directory";
import { getDb } from "@/db";
import { ministries } from "@/db/schema/base-lookup";
import { ministryMemberships } from "@/db/schema/facilities-registry";

export const dynamic = "force-dynamic";

export default async function MinistriesPage() {
  let items: PublicMinistryItem[] = [];

  try {
    const db = getDb();
    const [rows, counts] = await Promise.all([
      db
        .select({
          id: ministries.id,
          name: ministries.name,
          category: ministries.category,
          description: ministries.description,
        })
        .from(ministries)
        .where(eq(ministries.isActive, true))
        .orderBy(asc(ministries.category), asc(ministries.name)),
      db
        .select({
          ministryId: ministryMemberships.ministryId,
          memberCount: count(),
        })
        .from(ministryMemberships)
        .where(and(eq(ministryMemberships.status, "ACTIVE")))
        .groupBy(ministryMemberships.ministryId),
    ]);

    const countMap = new Map(counts.map((c) => [c.ministryId, Number(c.memberCount)]));
    items = rows.map((row) => ({
      ...row,
      memberCount: countMap.get(row.id) ?? 0,
    }));
  } catch {
    // Allow rendering before DB migration
  }

  return (
    <div>
      <PublicPageHero
        eyebrow="Fellowship & Service"
        title="Parish Ministries & Organizations"
        description="Meet the choirs, Caritas volunteers, youth groups, and catechists serving San Pedro Bautista Parish in Old Moriones, Ocampo each week."
        image="/images/parish-courtyard.jpg"
        imageAlt="Sunlit stone cloister arcade of San Pedro Bautista Parish"
      />

      <div className="mx-auto max-w-7xl space-y-12 px-5 py-14 sm:px-8 sm:py-20">
        <MinistriesDirectory ministries={items} />

        <div className="flex flex-wrap items-center justify-between gap-6 rounded-2xl border border-chiseled bg-travertine p-7 sm:p-9">
          <div className="max-w-xl space-y-1.5">
            <h2 className="font-serif text-2xl font-normal text-ink">
              Want to read parish updates and stories?
            </h2>
            <p className="text-sm text-muted-stone">
              Browse parish news, homilies, and reflections from our community.
            </p>
          </div>
          <Link
            href="/bulletins"
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-umber px-5 py-3 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
          >
            <span>Read Parish Bulletins</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
