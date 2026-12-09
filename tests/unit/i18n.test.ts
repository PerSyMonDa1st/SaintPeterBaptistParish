import { describe, expect, it } from "vitest";
import {
  DEFAULT_LOCALE,
  LOCALES,
  formatDayOfWeek,
  formatLocalizedDate,
  formatMassLanguage,
  formatStatusLabel,
  getDictionary,
  interpolate,
  isValidLocale,
  localizePath,
  localizeBlogPost,
  localizeBroadcastPlatform,
  localizeFacilityName,
  localizeFund,
  localizeFundName,
  localizeMassScheduleTitle,
  localizeMinistry,
  localizePriestBio,
  localizePriestTermStart,
  resolveLocale,
  stripLocalePrefix,
} from "@/i18n";

const SHARED_TRANSLATION_ALLOWLIST = new Set([
  "common.nav.menu",
  "common.monthsShort[2]",
  "common.monthsShort[4]",
  "common.statuses.LIVE",
  "common.massLanguages.tagalog",
  "common.massLanguages.bikol",
  "common.massLanguages.tagalogBikol",
  "home.marquee.items[0]",
  "home.massSpread.descriptionAfterPht",
  "home.servicesBento.giving.channels[0].title",
  "home.servicesBento.giving.channels[1].title",
  "home.servicesBento.quickTrack.ariaLabel",
  "home.trustAccordion.faqs[0].id",
  "home.trustAccordion.faqs[1].id",
  "home.trustAccordion.faqs[2].id",
  "home.trustAccordion.faqs[3].id",
  "contact.map.location",
  "contact.map.provinceBadge",
  "give.sidebar.bullet1Qr",
  "give.sidebar.bullet1Code",
  "give.sidebar.bullet3Code",
  "give.faqs[0].id",
  "give.faqs[1].id",
  "give.faqs[2].id",
  "give.form.modes.BANK",
  "give.form.donorNamePlaceholder",
  "give.form.donorEmailPlaceholder",
  "give.form.maribankQrLabel",
  "give.form.phonePlaceholder",
  "give.form.trackingCodeLabel",
  "give.form.maribankPanel.claimRefLabel",
  "live.prayerForm.yourNamePlaceholder",
  "sacraments.form.phonePlaceholder",
  "sacraments.form.trackingCodeLabel",
  "facilities.formCard.phonePlaceholder",
  "track.lookupCard.placeholder",
  "track.lookupCard.inputAria",
  "track.resultCard.trackingCodeSubtitle",
  "track.guideSidebar.bullet1Prefix",
  "track.guideSidebar.bullet2Prefix1",
  "track.guideSidebar.bullet2Prefix2",
  "trackApi.channels.MARIBANK_QRPH",
  "trackApi.channels.GCASH",
  "trackApi.channels.PAYMAYA",
  "trackApi.channels.CARD",
]);

function collectLeafIssues(
  enNode: unknown,
  otherNode: unknown,
  path: string,
  issues: string[]
): void {
  if (typeof enNode === "string") {
    if (typeof otherNode !== "string") {
      issues.push(`${path}: expected string, got ${typeof otherNode}`);
      return;
    }
    if (otherNode.trim().length === 0) {
      issues.push(`${path}: empty translation string`);
    }
    return;
  }

  if (Array.isArray(enNode)) {
    if (!Array.isArray(otherNode)) {
      issues.push(`${path}: expected array`);
      return;
    }
    if (enNode.length !== otherNode.length) {
      issues.push(`${path}: array length ${otherNode.length} !== ${enNode.length}`);
      return;
    }
    enNode.forEach((item, index) => {
      collectLeafIssues(item, otherNode[index], `${path}[${index}]`, issues);
    });
    return;
  }

  if (enNode && typeof enNode === "object") {
    if (!otherNode || typeof otherNode !== "object" || Array.isArray(otherNode)) {
      issues.push(`${path}: expected object`);
      return;
    }
    const enRecord = enNode as Record<string, unknown>;
    const otherRecord = otherNode as Record<string, unknown>;

    const enKeys = Object.keys(enRecord);
    const otherKeys = Object.keys(otherRecord);

    for (const key of enKeys) {
      if (!(key in otherRecord)) {
        issues.push(`${path}.${key}: missing key`);
      } else {
        collectLeafIssues(enRecord[key], otherRecord[key], `${path}.${key}`, issues);
      }
    }

    for (const key of otherKeys) {
      if (!(key in enRecord)) {
        issues.push(`${path}.${key}: unexpected extra key`);
      }
    }
  }
}

function collectUntranslatedLeaks(
  enNode: unknown,
  otherNode: unknown,
  path: string,
  leaks: string[]
): void {
  if (typeof enNode === "string") {
    if (typeof otherNode === "string" && enNode === otherNode) {
      if (!SHARED_TRANSLATION_ALLOWLIST.has(path)) {
        leaks.push(`${path}: ${JSON.stringify(enNode)}`);
      }
    }
    return;
  }

  if (Array.isArray(enNode) && Array.isArray(otherNode)) {
    enNode.forEach((item, index) => {
      collectUntranslatedLeaks(item, otherNode[index], `${path}[${index}]`, leaks);
    });
    return;
  }

  if (enNode && typeof enNode === "object" && otherNode && typeof otherNode === "object") {
    const enRecord = enNode as Record<string, unknown>;
    const otherRecord = otherNode as Record<string, unknown>;
    for (const key of Object.keys(enRecord)) {
      const nextPath = path ? `${path}.${key}` : key;
      collectUntranslatedLeaks(enRecord[key], otherRecord[key], nextPath, leaks);
    }
  }
}

describe("i18n dictionaries & helpers", () => {
  it("resolves valid and invalid locale values safely", () => {
    expect(DEFAULT_LOCALE).toBe("en");
    expect(isValidLocale("en")).toBe(true);
    expect(isValidLocale("tl")).toBe(true);
    expect(isValidLocale("bcl")).toBe(true);
    expect(isValidLocale("ceb")).toBe(false);
    expect(isValidLocale(null)).toBe(false);

    expect(resolveLocale("tl")).toBe("tl");
    expect(resolveLocale("bcl")).toBe("bcl");
    expect(resolveLocale("invalid")).toBe("en");
    expect(resolveLocale(undefined)).toBe("en");
  });

  it("maintains full key parity and non-empty strings across en, tl, and bcl", () => {
    const en = getDictionary("en");
    for (const locale of LOCALES) {
      const dict = getDictionary(locale);
      const issues: string[] = [];
      collectLeafIssues(en, dict, locale, issues);
      expect(issues).toEqual([]);
    }
  });

  it("prevents accidental untranslated English strings in tl and bcl", () => {
    const en = getDictionary("en");
    for (const locale of ["tl", "bcl"] as const) {
      const leaks: string[] = [];
      collectUntranslatedLeaks(en, getDictionary(locale), "", leaks);
      expect(leaks, `Untranslated strings in ${locale}`).toEqual([]);
    }
  });

  it("uses the configured parish brand name per language", () => {
    expect(getDictionary("en").common.siteName).toBe("St. Peter Baptist Parish");
    expect(getDictionary("tl").common.siteName).toBe("Parokya ni San Pedro Bautista");
    expect(getDictionary("bcl").common.siteName).toBe("Parokya ni San Pedro Bautista");
  });

  it("formats weekdays, dates, statuses, mass languages, and templates across locales", () => {
    expect(formatDayOfWeek(0, "en")).toBe("Sunday");
    expect(formatDayOfWeek(0, "tl")).toBe("Linggo");
    expect(formatDayOfWeek(0, "bcl")).toBe("Domingo");

    const sampleIso = "2026-08-30T09:00:00+08:00";
    expect(formatLocalizedDate(sampleIso, "en", "long")).toBe("August 30, 2026");
    expect(formatLocalizedDate(sampleIso, "tl", "long")).toBe("Agosto 30, 2026");
    expect(formatLocalizedDate(sampleIso, "bcl", "long")).toBe("Agosto 30, 2026");

    expect(formatStatusLabel("PENDING_APPROVAL", "en")).toBe("Pending Approval");
    expect(formatStatusLabel("PENDING_APPROVAL", "tl")).toBe("Naghihintay ng Pag-apruba");
    expect(formatStatusLabel("PENDING_APPROVAL", "bcl")).toBe("Naghahalat nin Pag-aprubar");
    expect(formatStatusLabel("CUSTOM_NEW_STATUS", "bcl")).toBe("Custom New Status");

    expect(formatMassLanguage("English", "tl")).toBe("Ingles");
    expect(formatMassLanguage("Bilingual", "bcl")).toBe("Bilingguwal");
    expect(formatMassLanguage("Bikol / English", "bcl")).toBe("Bikol / Ingles");

    expect(interpolate("Ordained {year}", { year: 2015 })).toBe("Ordained 2015");
  });

  it("translates seeded funds, ministries, bulletins, schedules, facilities, and priest records", () => {
    expect(localizeFundName("Caritas / Social Action Fund", "tl", "CARITAS")).toBe(
      "Pondo ng Caritas / Gawaing Panlipunan"
    );
    expect(localizeFundName("Caritas / Social Action Fund", "bcl", "CARITAS")).toBe(
      "Pondo kan Caritas / Serbisyong Sosyal"
    );

    const fundTl = localizeFund(
      { code: "GEN", name: "General Parish Fund", description: "Day-to-day parish operations" },
      "tl"
    );
    expect(fundTl.name).toBe("Pangkalahatang Pondo ng Parokya");
    expect(fundTl.description).toBe("Pang-araw-araw na operasyon ng parokya");

    const customFund = localizeFund(
      { code: "CUSTOM", name: "Roof Restoration Drive", description: "Custom staff fund" },
      "bcl"
    );
    expect(customFund.name).toBe("Roof Restoration Drive");

    const minEn = localizeMinistry(
      {
        name: "San Pedro Bautista Parish Choir & Sacred Music",
        description:
          "Leads congregational song, traditional Tagalog and English hymns, and seasonal solemnities.",
      },
      "en"
    );
    expect(minEn.name).toBe("St. Peter Baptist Parish Choir & Sacred Music");

    const minBcl = localizeMinistry(
      {
        name: "Catechetical & Family Formation Ministry",
        description:
          "Guides pre-Jordan baptismal seminars, First Communion catechism, and Pre-Cana marriage sessions.",
      },
      "bcl"
    );
    expect(minBcl.name).toBe("Ministeryo sa Katesismo asin Pagpabaskog kan Pamilya");
    expect(minBcl.description).toContain("bonyag");

    const customMin = localizeMinistry(
      { name: "New Parish Choir", description: "Custom group description" },
      "tl"
    );
    expect(customMin.name).toBe("New Parish Choir");
    expect(customMin.description).toBe("Custom group description");

    const postBcl = localizeBlogPost(
      {
        slug: "restoring-our-franciscan-sanctuary-and-parish-commons",
        title: "Church Maintenance & Parish Office Updates in Old Moriones, Ocampo",
        excerpt:
          "Updates on our ongoing church repair work and how parishioners in Old Moriones and abroad can now request Masses and certificates online.",
        authorName: "Parish Office & Building Committee",
        content:
          "Families across Old Moriones, Ocampo, Camarines Sur and neighboring barangays gather at San Pedro Bautista Parish every week for Sunday Mass, baptisms, weddings, and quiet prayer.\n\nThis year, our Building Committee focused on church roof repairs, stonework maintenance, and keeping the main church comfortable for elderly parishioners and families while making everyday parish requests easier for those working out of town or overseas.\n\nOnline Mass intentions, certificate requests, and verified GCash or bank donations go directly into the same parish records used at our office desk. Whether you drop by after the 7:00 AM Sunday Mass or send a request from abroad, our parish secretaries process every submission with an Official Receipt.",
      },
      "bcl"
    );
    expect(postBcl.title).toContain("Pagmantenir kan Simbahan");
    expect(postBcl.content).toContain("Parokya ni San Pedro Bautista");
    expect(postBcl.authorName).toBe("Opisina kan Parokya asin Komite sa Edipisyo");

    expect(localizeMassScheduleTitle("Sunday Morning Mass", "tl")).toBe(
      "Pang-umagang Misa sa Linggo"
    );
    expect(localizeMassScheduleTitle("Sunday Fiesta Livestreamed Mass", "bcl")).toBe(
      "Live na Misa sa Domingo"
    );

    expect(localizeFacilityName("Main Church", "tl")).toBe("Punong Simbahan");
    expect(localizeFacilityName("Adoration Chapel", "bcl")).toBe("Kapilya nin Adorasyon");

    expect(localizePriestTermStart("Current Assignment", "tl")).toBe("Kasalukuyang Destino");
    expect(localizePriestTermStart("Current Assignment", "bcl")).toBe("Presenteng Destino");
    expect(
      localizePriestBio(
        "Currently serving as Parish Priest of San Pedro Bautista Parish in Barangay Old Moriones, Ocampo, Camarines Sur under the Roman Catholic Archdiocese of Caceres.",
        "en"
      )
    ).toContain("St. Peter Baptist Parish");
    expect(localizeBroadcastPlatform("YOUTUBE")).toBe("YouTube");
  });

  it("strips locale prefixes and localizes public paths cleanly", () => {
    expect(stripLocalePrefix("/")).toEqual({ locale: null, pathname: "/" });
    expect(stripLocalePrefix("/tl")).toEqual({ locale: "tl", pathname: "/" });
    expect(stripLocalePrefix("/tl/about")).toEqual({ locale: "tl", pathname: "/about" });
    expect(stripLocalePrefix("/bcl/bulletins/post-1")).toEqual({
      locale: "bcl",
      pathname: "/bulletins/post-1",
    });

    expect(localizePath("/", "en")).toBe("/");
    expect(localizePath("/", "tl")).toBe("/tl");
    expect(localizePath("/", "bcl")).toBe("/bcl");
    expect(localizePath("/masses", "tl")).toBe("/tl/masses");
    expect(localizePath("/tl/masses", "en")).toBe("/masses");
    expect(localizePath("/tl/masses", "bcl")).toBe("/bcl/masses");
    expect(localizePath("/track?code=SPBP-123#top", "tl")).toBe("/tl/track?code=SPBP-123#top");
    expect(localizePath("/admin/blogs", "tl")).toBe("/admin/blogs");
    expect(localizePath("#mass-schedule", "bcl")).toBe("#mass-schedule");
    expect(localizePath("https://facebook.com/SPBPOldMoriones", "tl")).toBe(
      "https://facebook.com/SPBPOldMoriones"
    );
  });
});
