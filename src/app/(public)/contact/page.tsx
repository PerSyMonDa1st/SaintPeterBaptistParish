import { ArrowRight, Building2, Clock, HeartHandshake, MapPin, Play, Search } from "lucide-react";
import Link from "next/link";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import { InView } from "@/components/motion-primitives";

const OFFICE_LINKS = [
  {
    href: "/live",
    icon: Play,
    label: "Mass Broadcast",
    title: "Watch Live Mass",
    description: "Join live YouTube and Facebook celebrations or watch recent Sunday Mass replays.",
    cta: "Open Live Stream Hub",
  },
  {
    href: "/facilities",
    icon: Building2,
    label: "Halls & Events",
    title: "Events & Parish Halls",
    description: "See the upcoming parish calendar or request the Main Church, Parish Hall, or Adoration Chapel.",
    cta: "View Events & Facilities",
  },
  {
    href: "/track",
    icon: Search,
    label: "Request Lookup",
    title: "Track Request or Receipt",
    description: "Check approval status or download your Official Receipt PDF using your SPBP tracking code.",
    cta: "Track Submission",
  },
  {
    href: "/give",
    icon: HeartHandshake,
    label: "Support Parish Life",
    title: "Online Donations & Pledges",
    description: "Donate via GCash, Maya, QR Ph, Card, or Bank Transfer and receive an Official Parish Receipt.",
    cta: "Go to Online Donations",
  },
] as const;

export default function ContactPage() {
  return (
    <div>
      <PublicPageHero
        eyebrow="Parish Office"
        title="Contact & Visit the Parish"
        description="Visit our parish office in Old Moriones, Ocampo, Camarines Sur, check office services, or follow up on an online request."
        image="/images/parish-courtyard.jpg"
        imageAlt="Sunlit stone cloister and courtyard of San Pedro Bautista Parish"
      />

      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          <InView className="lg:col-span-5">
            <aside className="space-y-6 rounded-2xl border border-chiseled bg-travertine p-7 sm:p-8">
              <div>
                <p className="font-serif text-sm italic text-brass">Location &amp; Walk-In Desk</p>
                <h2 className="mt-1.5 font-serif text-3xl font-normal text-ink">
                  San Pedro Bautista Parish
                </h2>
              </div>

              <div className="space-y-4 border-t border-chiseled pt-5 text-sm text-ink-secondary">
                <div className="flex items-start gap-3">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-umber" aria-hidden="true" />
                  <div>
                    <div className="font-semibold text-ink">Parish Address</div>
                    <p className="mt-0.5 text-muted-stone">
                      Old Moriones, Ocampo, Camarines Sur
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-umber" aria-hidden="true" />
                  <div>
                    <div className="font-semibold text-ink">Parish Office Services</div>
                    <p className="mt-0.5 leading-relaxed text-muted-stone">
                      Our parish secretaries handle Mass intentions, baptism and marriage scheduling, certificate releases, and walk-in cash Official Receipts in Philippine Time (PHT).
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 border-t border-chiseled pt-5">
                <Link
                  href="/masses"
                  className="inline-flex items-center gap-1.5 rounded-md bg-umber px-4 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
                >
                  <span>Mass Schedules</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  href="/sacraments"
                  className="inline-flex items-center gap-1.5 rounded-md border border-chiseled bg-paper px-4 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-brass"
                >
                  <span>Sacrament Requests</span>
                </Link>
              </div>
            </aside>
          </InView>

          <InView className="lg:col-span-7">
            <div className="grid gap-5 sm:grid-cols-2">
              {OFFICE_LINKS.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group flex flex-col justify-between rounded-2xl border border-chiseled bg-paper p-6 shadow-xs transition-colors hover:border-brass"
                  >
                    <div>
                      <span className="inline-flex items-center gap-2 text-xs font-semibold text-brass">
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{item.label}</span>
                      </span>
                      <h3 className="mt-3 font-serif text-2xl font-normal text-ink transition-colors group-hover:text-umber">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-muted-stone">
                        {item.description}
                      </p>
                    </div>
                    <div className="mt-6 inline-flex items-center gap-1.5 border-t border-parchment pt-4 text-xs font-semibold text-umber">
                      <span>{item.cta}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>
                  </Link>
                );
              })}
            </div>
          </InView>
        </div>
      </div>
    </div>
  );
}
