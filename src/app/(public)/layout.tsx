import Image from "next/image";
import Link from "next/link";
import { ParishEmblem } from "@/components/layout/parish-emblem";
import { PublicHeader } from "@/components/layout/public-header";
import { ScrollProgress } from "@/components/motion-primitives";
import { getEnv } from "@/lib/env";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  const parishName = getEnv().PARISH_NAME;

  return (
    <div className="flex min-h-screen flex-col bg-limestone text-ink">
      <ScrollProgress />
      <PublicHeader parishName={parishName} />

      <main className="w-full flex-1">{children}</main>

      <footer className="border-t border-walnut-edge bg-ink text-walnut-body">
        <div className="mx-auto max-w-7xl px-5 pb-12 pt-16 sm:px-8 sm:pt-20">
          <div className="grid gap-12 border-b border-walnut-edge pb-14 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-5">
              <div className="flex items-center gap-3 text-walnut-ink">
                <ParishEmblem className="h-11 w-11 shrink-0" />
                <span className="font-serif text-2xl font-normal tracking-[-0.02em]">
                  {parishName}
                </span>
              </div>
              <p className="max-w-sm text-sm leading-relaxed text-walnut-body/85">
                Official parish website of San Pedro Bautista Parish in Old Moriones, Ocampo, Camarines Sur.
              </p>
              <div className="flex items-center gap-3.5 pt-1">
                <Image
                  src="/images/archdiocese-of-caceres-logo.png"
                  alt="Archdiocese of Caceres coat of arms"
                  width={36}
                  height={50}
                  className="h-12 w-auto shrink-0"
                />
                <div className="border-l border-walnut-edge pl-3.5">
                  <div className="font-serif text-base font-normal text-walnut-ink">
                    Archdiocese of Caceres
                  </div>
                  <div className="mt-0.5 text-xs text-walnut-muted">
                    Old Moriones, Ocampo, Camarines Sur · Philippine Time (PHT)
                  </div>
                </div>
              </div>
            </div>

            <div className="grid gap-8 sm:grid-cols-3 lg:col-span-7">
              <div className="space-y-3.5">
                <h2 className="font-serif text-base font-medium text-walnut-ink">
                  Worship &amp; Community
                </h2>
                <ul className="space-y-2.5 text-sm text-walnut-body">
                  <li>
                    <Link href="/about" className="transition-colors hover:text-walnut-ink">
                      About the Parish
                    </Link>
                  </li>
                  <li>
                    <Link href="/priests" className="transition-colors hover:text-walnut-ink">
                      Assigned Priests
                    </Link>
                  </li>
                  <li>
                    <Link href="/live" className="transition-colors hover:text-walnut-ink">
                      Live Mass &amp; Archive
                    </Link>
                  </li>
                  <li>
                    <Link href="/masses" className="transition-colors hover:text-walnut-ink">
                      Mass Schedules &amp; Intentions
                    </Link>
                  </li>
                  <li>
                    <Link href="/ministries" className="transition-colors hover:text-walnut-ink">
                      Parish Ministries
                    </Link>
                  </li>
                  <li>
                    <Link href="/bulletins" className="transition-colors hover:text-walnut-ink">
                      Parish Bulletins
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="space-y-3.5">
                <h2 className="font-serif text-base font-medium text-walnut-ink">
                  Giving &amp; Sacraments
                </h2>
                <ul className="space-y-2.5 text-sm text-walnut-body">
                  <li>
                    <Link href="/give" className="transition-colors hover:text-walnut-ink">
                      Online Donations &amp; Pledges
                    </Link>
                  </li>
                  <li>
                    <Link href="/sacraments" className="transition-colors hover:text-walnut-ink">
                      Sacramental Bookings
                    </Link>
                  </li>
                  <li>
                    <Link href="/sacraments" className="transition-colors hover:text-walnut-ink">
                      Certified Certificates
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="space-y-3.5">
                <h2 className="font-serif text-base font-medium text-walnut-ink">
                  Parish Office
                </h2>
                <ul className="space-y-2.5 text-sm text-walnut-body">
                  <li>
                    <Link href="/track" className="transition-colors hover:text-walnut-ink">
                      Track Request or Receipt
                    </Link>
                  </li>
                  <li>
                    <Link href="/facilities" className="transition-colors hover:text-walnut-ink">
                      Events &amp; Hall Reservations
                    </Link>
                  </li>
                  <li>
                    <Link href="/contact" className="transition-colors hover:text-walnut-ink">
                      Contact &amp; Parish Office
                    </Link>
                  </li>
                  <li>
                    <Link href="/admin" className="transition-colors hover:text-walnut-ink">
                      Parish Staff Portal
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-7 text-xs text-walnut-dim">
            <span>{parishName}</span>
            <span>No account sign-up required for parishioners</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
