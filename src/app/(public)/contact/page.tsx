import {
  ArrowRight,
  Building2,
  Clock,
  Compass,
  ExternalLink,
  HeartHandshake,
  MapPin,
  Navigation,
  Play,
  Search,
} from "lucide-react";
import Link from "next/link";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import { InView } from "@/components/motion-primitives";

const GOOGLE_MAPS_QUERY =
  "San Pedro Bautista Parish, Old Moriones, Ocampo, Camarines Sur, Philippines";
const GOOGLE_MAPS_EMBED_URL = `https://maps.google.com/maps?q=${encodeURIComponent(
  GOOGLE_MAPS_QUERY
)}&t=&z=16&ie=UTF8&iwloc=&output=embed`;
const GOOGLE_MAPS_VIEW_URL = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
  GOOGLE_MAPS_QUERY
)}`;
const GOOGLE_MAPS_DIRECTIONS_URL = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
  GOOGLE_MAPS_QUERY
)}`;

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
    description: "Donate via GCash, MariBank QR Ph, or bank transfer and receive an Official Parish Receipt.",
    cta: "Go to Online Donations",
  },
] as const;

export default function ContactPage() {
  return (
    <div>
      <PublicPageHero
        eyebrow="Parish Office & Location"
        title="Contact & Visit the Parish"
        description="Find San Pedro Bautista Parish in Barangay Old Moriones, Ocampo, Camarines Sur, check walk-in office services, or follow up on an online request."
        image="/images/parish-courtyard.jpg"
        imageAlt="Sunlit stone cloister and courtyard of San Pedro Bautista Parish"
      />

      <div className="mx-auto max-w-7xl space-y-14 px-5 py-14 sm:px-8 sm:py-20">
        {/* Location Map & Address Spread */}
        <InView>
          <section className="grid gap-8 lg:grid-cols-12 lg:items-stretch">
            <aside className="flex flex-col justify-between space-y-6 rounded-3xl border border-chiseled bg-travertine p-7 sm:p-8 lg:col-span-5">
              <div className="space-y-6">
                <div>
                  <p className="font-serif text-sm italic text-brass-deep">
                    Location &amp; Walk-In Desk
                  </p>
                  <h2 className="mt-1.5 font-serif text-3xl font-normal text-ink">
                    San Pedro Bautista Parish
                  </h2>
                  <p className="mt-1 text-xs text-muted-stone">
                    Roman Catholic Archdiocese of Caceres · Vicariate of St. Clare of Assisi
                  </p>
                </div>

                <div className="space-y-4 border-t border-chiseled pt-5 text-sm text-ink-secondary">
                  <div className="flex items-start gap-3">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-umber" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-ink">Parish Address</div>
                      <p className="mt-0.5 text-muted-stone">
                        Barangay Old Moriones, Ocampo, Camarines Sur, 4419, Philippines
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <Compass className="mt-0.5 h-4 w-4 shrink-0 text-umber" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-ink">Landmarks &amp; Directions</div>
                      <p className="mt-0.5 leading-relaxed text-muted-stone">
                        Located in Old Moriones near the foot of Mount Isarog, accessible from
                        Ocampo town proper and the Naga–Pili–Ocampo national corridor.
                      </p>
                      <p className="mt-1 font-mono text-xs text-ash-stone">
                        Ocampo Reference: 13.5614° N, 123.3761° E
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-umber" aria-hidden="true" />
                    <div>
                      <div className="font-semibold text-ink">Parish Office Services</div>
                      <p className="mt-0.5 leading-relaxed text-muted-stone">
                        Our parish secretaries handle Mass intentions, baptism and marriage scheduling,
                        certificate releases, and walk-in cash Official Receipts in Philippine Time (PHT).
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3 border-t border-chiseled pt-5">
                <div className="flex flex-wrap gap-2.5">
                  <a
                    href={GOOGLE_MAPS_DIRECTIONS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md bg-umber px-4 py-2.5 text-xs font-semibold text-walnut-ink transition-colors hover:bg-umber-hover"
                  >
                    <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Get Directions</span>
                    <ExternalLink className="h-3 w-3 opacity-80" aria-hidden="true" />
                  </a>
                  <a
                    href={GOOGLE_MAPS_VIEW_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border border-chiseled bg-paper px-4 py-2.5 text-xs font-semibold text-ink transition-colors hover:border-brass"
                  >
                    <span>Open in Google Maps</span>
                    <ExternalLink className="h-3 w-3 text-muted-stone" aria-hidden="true" />
                  </a>
                </div>

                <div className="flex flex-wrap gap-3 pt-1 text-xs">
                  <Link href="/about" className="font-semibold text-umber hover:underline">
                    About the Parish
                  </Link>
                  <span className="text-ash-stone">·</span>
                  <Link href="/priests" className="font-semibold text-umber hover:underline">
                    Assigned Priests
                  </Link>
                  <span className="text-ash-stone">·</span>
                  <Link href="/masses" className="font-semibold text-umber hover:underline">
                    Mass Schedules
                  </Link>
                  <span className="text-ash-stone">·</span>
                  <Link href="/sacraments" className="font-semibold text-umber hover:underline">
                    Sacrament Requests
                  </Link>
                </div>
              </div>
            </aside>

            <div className="flex flex-col overflow-hidden rounded-3xl border border-chiseled bg-paper shadow-xs lg:col-span-7">
              <div className="flex items-center justify-between gap-3 border-b border-parchment px-6 py-4">
                <div>
                  <div className="text-xs font-semibold text-brass-deep">Interactive Parish Map</div>
                  <div className="font-serif text-lg text-ink">
                    Old Moriones, Ocampo, Camarines Sur
                  </div>
                </div>
                <span className="rounded-full border border-chiseled bg-travertine px-3 py-1 text-xs font-medium text-muted-stone">
                  Camarines Sur
                </span>
              </div>
              <div className="relative min-h-[340px] flex-1 bg-travertine">
                <iframe
                  title="Map of San Pedro Bautista Parish in Old Moriones, Ocampo, Camarines Sur"
                  src={GOOGLE_MAPS_EMBED_URL}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="h-full min-h-[340px] w-full border-0"
                />
              </div>
            </div>
          </section>
        </InView>

        {/* Online Services Grid */}
        <InView>
          <section className="space-y-5">
            <div>
              <p className="font-serif text-sm italic text-brass-deep">Online &amp; Walk-In Desk</p>
              <h2 className="mt-1 font-serif text-2xl font-normal text-ink sm:text-3xl">
                Common Parish Transactions
              </h2>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {OFFICE_LINKS.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group flex flex-col justify-between rounded-2xl border border-chiseled bg-paper p-6 shadow-xs transition-colors hover:border-brass"
                  >
                    <div>
                      <span className="inline-flex items-center gap-2 text-xs font-semibold text-brass-deep">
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
          </section>
        </InView>
      </div>
    </div>
  );
}
