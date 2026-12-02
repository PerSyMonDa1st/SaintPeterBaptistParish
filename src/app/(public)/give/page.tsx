import { ArrowRight, Plus, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { GiveForms } from "@/components/giving/give-forms";
import { PublicPageHero } from "@/components/layout/public-page-hero";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  InView,
} from "@/components/motion-primitives";

const GIVING_FAQS = [
  {
    id: "or-codes",
    question: "What is the difference between WEB- and LOC- receipts?",
    answer:
      "Online GCash, MariBank QR Ph, and bank transfer donations receive a WEB- numbered Official Receipt PDF once verified. Walk-in cash donations at the parish office receive a LOC- printed receipt. Both include QR verification.",
  },
  {
    id: "bank-verify",
    question: "How long does GCash or QR transfer verification take?",
    answer:
      "Parish finance staff review uploaded GCash, MariBank QR Ph, or bank transfer screenshots/PDFs during office hours. Once confirmed, your tracking code immediately updates and unlocks the Official Receipt PDF download.",
  },
  {
    id: "anonymous-give",
    question: "Can I give anonymously and still keep an Official Receipt?",
    answer:
      "Yes. Checking Give anonymously prints 'Anonymous' on the Official Receipt document while preserving your private tracking code so you can still verify payment and download your PDF.",
  },
] as const;

export default function GivePage() {
  return (
    <div>
      <PublicPageHero
        eyebrow="Online Donations"
        title="Donations & Parish Giving"
        description="Support parish ministries, church maintenance, and Caritas outreach via GCash, MariBank InstaPay / QR Ph, or recurring pledges with Official Parish Receipts."
        image="/images/parish-courtyard.jpg"
        imageAlt="Sunlit stone cloister arcade of San Pedro Bautista Parish"
      />

      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          <InView className="lg:col-span-8">
            <GiveForms />
          </InView>

          <InView className="space-y-6 lg:sticky lg:top-24 lg:col-span-4">
            <aside className="space-y-5 rounded-3xl border border-chiseled bg-travertine p-6 sm:p-8">
              <div className="flex items-center gap-2.5 text-xs font-semibold text-olive">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>Verified Parish Registry</span>
              </div>
              <h2 className="font-serif text-2xl font-normal leading-snug text-ink">
                Official Parish Receipts
              </h2>
              <p className="text-sm leading-relaxed text-muted-stone">
                Every confirmed donation is recorded under its chosen parish fund and issued a numbered Official Receipt.
              </p>
              <ul className="space-y-3 border-t border-chiseled pt-5 text-xs leading-relaxed text-ink-secondary">
                <li>
                  Send via <span className="font-semibold text-umber">GCash (0994 301 6583)</span> or{" "}
                  <span className="font-semibold text-umber">MariBank InstaPay / QR Ph</span> and attach your confirmation slip to receive a{" "}
                  <span className="font-semibold text-umber">WEB-</span> Official Receipt once verified.
                </li>
                <li>
                  Parish finance staff confirm uploaded transfer slips directly against parish accounts before receipt issuance.
                </li>
                <li>
                  Walk-in cash offerings at the parish desk immediately issue a{" "}
                  <span className="font-semibold text-umber">LOC-</span> printed receipt.
                </li>
              </ul>
              <Link
                href="/track"
                className="inline-flex items-center gap-1.5 pt-1 text-xs font-semibold text-umber underline decoration-brass underline-offset-4 transition-colors hover:text-ink"
              >
                <span>Already gave? Track receipt status</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </aside>

            <div className="rounded-3xl border border-chiseled bg-paper p-6 sm:p-7">
              <p className="font-serif text-sm italic text-brass">Donation Questions</p>
              <Accordion
                defaultValue="or-codes"
                className="mt-3 divide-y divide-parchment"
              >
                {GIVING_FAQS.map((item) => (
                  <AccordionItem key={item.id} value={item.id}>
                    <AccordionTrigger className="py-3.5 text-left transition-colors hover:text-umber">
                      <span className="pr-4 text-sm font-semibold text-ink">{item.question}</span>
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-chiseled bg-limestone text-umber transition-transform duration-300 group-data-[expanded]:rotate-45 group-data-[expanded]:border-umber group-data-[expanded]:bg-umber group-data-[expanded]:text-walnut-ink">
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </AccordionTrigger>
                    <AccordionContent>
                      <p className="pb-4 pr-4 text-xs leading-relaxed text-muted-stone">
                        {item.answer}
                      </p>
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>
          </InView>
        </div>
      </div>
    </div>
  );
}
