import type { DeepString } from "../../types";
import type { enHome } from "../en/home";

export const bclHome: DeepString<typeof enHome> = {
  hero: {
    imageAlt: "Nasikatan kan aldaw na mga arko asin tukawan na kahoy sa laog kan Parokya ni San Pedro Bautista",
    liveNowBadge: "Live na Misa",
    watchLiveLink: "Makikabtang sa Livestream",
    dismissLiveCardAria: "Isara an abiso kan live na Misa",
    eyebrow: "Arkidiyosesis nin Caceres",
    title: "Maogmang Pag-abot sa Parokya ni San Pedro Bautista",
    subtitle: "Makikabtang sa live na Misa, mag-atang nin intensyon, o magpareserba nin sakramento online.",
    massScheduleCta: "Iskedyul nin Misa",
    watchLiveCta: "Maghiling nin Live na Misa",
    offerIntentionCta: "Mag-atang nin Intensyon sa Misa",
    sundayMassLabel: "Misa sa Domingo",
    defaultMassSchedule: "Mga Misa kada Domingo asin Aldaw nin Semana (Oras sa Pilipinas)",
    upcomingSpecialLabel: "Madatong",
    onlineDonationsLabel: "Online na Donasyon",
    onlineDonationsValue: "GCash, QR Ph asin Opisyal na Resibo",
    alreadySubmittedLabel: "Nakapagpasa na?",
    trackCta: "Susogon an Kahagadan o Resibo",
    scrollAriaLabel: "Mag-scroll pasiring sa semanal na iskedyul nin Misa",
  },
  marquee: {
    ariaLabel: "Mga ministeryo asin serbisyo kan parokya",
    items: [
      "Old Moriones, Ocampo, Camarines Sur",
      "Mga Misa kada Domingo asin Aldaw nin Semana",
      "Online na Donasyon (GCash asin QR Ph)",
      "Bonyag, Kasal asin Kahagadan nin Sertipiko",
      "Opisyal na Resibo kan Parokya",
      "Live na Misa sa YouTube asin Facebook",
      "Walk-In asin Online na Opisina kan Parokya",
    ],
  },
  massSpread: {
    eyebrow: "Mga Oras nin Misa",
    title: "Semanal na Iskedyul nin Misa",
    descriptionBeforePht:
      "Makiiba samo sa simbahan sa Old Moriones, Ocampo, Camarines Sur o mangadyi kaiba mi online. Gabos na iskedyul nasa ",
    descriptionPht: "Oras sa Pilipinas (PHT)",
    descriptionAfterPht: ".",
    altarImageAlt:
      "Mga nakasinding kandila sa altar sa mga tansong kandelero sa hinabing lino",
    altarCaption:
      "Mag-atang nin intensyon sa Misa para sa pagpasalamat, pagpaomay, o gadan na namomotan sa buhay.",
    offerIntentionCta: "Mag-atang nin Intensyon sa Misa",
    watchLiveCta: "Maghiling nin Live na Misa",
    filterAriaLabel: "Pilion an mga iskedyul nin Misa susog sa aldaw",
    tabs: {
      all: "Gabos na Misa",
      sunday: "Domingo",
      weekday: "Lunes–Biyernes asin Sabado",
    },
    countSingular: "{count} nakaiskedyul na Misa",
    countPlural: "{count} nakaiskedyul na Misa",
    emptyInitial: "Mahihiling digdi an mga semanal na iskedyul kun mai-update na kan Opisina kan Parokya.",
    emptyFiltered: "Mayo pang nakalistang Misa para sa aldaw na ini.",
    specialLabel: "Espesyal",
    livestreamedBadge: "May Livestream",
    intentionsCardTitle: "Mga Intensyon sa Misa",
    intentionsCardBody:
      "Magpadara nin intensyon para sa pagpasalamat, kalag, pagpaomay, o anibersaryo online maski nuarin. An mga kumpirmadong ngaran ibinabale sa listahan nin intensyon sa Misa.",
    officeDeskTitle: "Desk kan Opisina kan Parokya",
    officeDeskBody:
      "Mas gusto magpasa nin personal? Magbisita sa bintana kan opisina nin parokya bago o pagkatapos kan Misa.",
    scheduleIntentionCta: "Magpa-iskedyul nin Intensyon sa Misa",
  },
  journalAndMinistries: {
    eyebrow: "Mga Bareta asin Paghorop-horop kan Parokya",
    title: "Mga Isturya hale sa Samuyang Parokya",
    viewAllBulletins: "Basahon gabos na bareta kan parokya",
    readArticle: "Basahon an artikulo",
    ministriesEyebrow: "Mga Aktibong Organisasyon kan Parokya",
    ministriesTitle: "Magserbi kaiba kan samuyang mga ministeryo",
    ministriesBody:
      "Mag-iba sa koro, Caritas, mga hobenes, o grupo nin mga katekista na naglilingkod sa Old Moriones, Ocampo, asin mga kataid na barangay kada semana.",
    exploreMinistries: "Hilingon an Gabos na Ministeryo",
  },
  servicesBento: {
    eyebrow: "Mga Serbisyo kan Opisina kan Parokya",
    title: "Online na Serbisyo asin Desk kan Parokya",
    subtitle:
      "An mga online na kahagadan, donasyon, asin pagpareserba diretsong nagduduman sa parehong rekord na ginagamit kan opisina kan parokya aroaldaw.",
    giving: {
      courtyardImageAlt:
        "Nasikatan kan aldaw na arkadang gapo asin bukas na pinto na kahoy kan parokya",
      badge: "Online na Donasyon",
      channelsButton: "Mga paagi nin pagdonar",
      dialogEyebrow: "Mga Opisyal na Paagi kan Parokya",
      dialogTitle: "Mga paagi sa pagtabang sa parokya",
      channels: [
        {
          title: "Tulos na MariBank QR Ph",
          detail:
            "I-scan an samuyang QR Ph kan parokya hale sa GCash, Maya, BPI, BDO, LandBank, o MariBank para sa awtomatikong kumpirmasyon nin resibo.",
        },
        {
          title: "MariBank · InstaPay / QR Ph",
          detail:
            "I-scan an samuyang QR code kan parokya hale sa MariBank, GCash, Maya, BDO, BPI, LandBank, o maski arin na InstaPay bank app.",
        },
        {
          title: "Regular na Bulanang Panuga",
          detail:
            "Magbugtak nin semanal, bulanan, kada tolong bulan, o taonan na suporta para sa parokya, pagmantenir, o Caritas.",
        },
        {
          title: "Opisyal na Resibo kan Parokya",
          detail:
            "Kada kumpirmadong donasyon sa PHP igwa nin nada-download na PDF na resibo na may QR beripikasyon.",
        },
      ],
      dialogCta: "Magduman sa Online na Donasyon",
      headline: "Suportaran an buhay-parokya, pagmantenir kan simbahan, asin Caritas",
      body: "Magdonar gamit an MariBank InstaPay / QR Ph (naggana sa GCash, Maya, BPI, asin BDO), o regular na bulanan na panuga. Kada kumpirmadong donasyon nakakaresibe nin Opisyal na Resibo sa PHP.",
      cta: "Magdonar Online",
    },
    sacraments: {
      eyebrow: "Mga Sakramento asin Sertipiko",
      title: "Mga Sakramento asin Sertipiko",
      body: "Magpareserba nin Bonyag, Kasal, Kumpil, Lubong, o Paglahid sa May Helang, o maghagad nin sertipikadong katibayan online.",
      cta: "Maghagad nin sakramento o sertipiko",
      note: "Pribadong pag-upload nin dokumento",
    },
    facilities: {
      eyebrow: "Simbahan asin Bulwagan kan Parokya",
      title: "Mga Okasyon asin Bulwagan",
      body: "Hilingon an mga madatong na okasyon kan parokya asin magpareserba kan Pangenot na Simbahan, Bulwagan kan Parokya, o Kapilya nin Adorasyon.",
      cta: "Hilingon an kalendaryo asin magpareserba",
      note: "Sinusuri kan kawani sa opisina",
    },
    quickTrack: {
      eyebrow: "Susogon an Saimong Kahagadan",
      title: "Susogon an Kahagadan o Opisyal na Resibo",
      body: "Ilaog an saimong tracking code tanganing mahiling an pag-aprubar o ma-download an saimong Opisyal na Resibo PDF.",
      placeholder: "Ilaog an code (SPBP-XXXX-XXXX-XXXX-XXXX)",
      ariaLabel: "Tracking code",
      submit: "Susogon an Estado",
      checking: "Sinusuri...",
    },
  },
  trustAccordion: {
    eyebrow: "Mga Parating Hapot",
    title: "Kun Paano Nagtatrabaho Online an Opisina kan Parokya",
    body: "Nakaistar ka man sa Old Moriones, Ocampo o nagtatrabaho sa ibang nasyon, an saimong mga online na kahagadan inaasikaso kan parehong kawani sa opisina na naglilingkod sa mga walk-in na pamilya.",
    verifyLink: "Magberipika nin Opisyal na Resibo o Tracking Code",
    faqs: [
      {
        id: "no-login",
        question: "Kaipuhan pa bang maggibo nin account o password an mga parokyano?",
        answer:
          "Dai. Puwede kang maghagad nin intensyon sa Misa, magpareserba nin sakramento o sertipiko, magpareserba nin bulwagan, o magpadara nin donasyon na dai na naggigibo nin account. Kada pagpasa nagtatao nin tracking code tanganing mahiling an update maski nuarin.",
      },
      {
        id: "payments",
        question: "Paano bineberipika an mga paglipat sa GCash asin QR Ph?",
        answer:
          "Ipadara an eksaktong kantidad na ipinapahiling sa pahina nin Magdonar gamit an MariBank InstaPay / QR Ph hale sa GCash, Maya, MariBank, BPI, BDO, LandBank, o maski arin na InstaPay app. Awtomatikong pigtutugma an bayad—dai na kaipuhan nin screenshot—parating sa laog nin 1–2 minuto, asin tulos na mabubuksan an saimong Opisyal na Resibo PDF.",
      },
      {
        id: "privacy",
        question: "Pinapadanay daw na pribado an mga dokumentong sakramental asin rekord kan PSA?",
        answer:
          "Iyo. An mga na-upload na sertipiko kan PSA asin balidong ID nakasaray nin ligtas asin an mga awtorisadong kawani sana kan parokya na nag-aasikaso kan saimong kahagadan an makakahiling.",
      },
      {
        id: "offline-sync",
        question: "Puwede pa man giraray magbisita nin personal sa opisina kan parokya?",
        answer:
          "Iyo. An samuyang opisina kan parokya sa Old Moriones, Ocampo naglilingkod sa mga walk-in na parokyano aroaldaw, maski mayo nin internet. An mga walk-in na resibo asin pagpareserba awtomatikong nagsi-sync pagbalik kan koneksyon.",
      },
    ],
  },
  closingBand: {
    imageAlt: "Mga nakalinyang kandila sa laog kan makasaysayang kapilya sa paghapon",
    eyebrow: "Parokya ni San Pedro Bautista, Old Moriones, Ocampo",
    title: "Mangadyi kaiba an samuyang parokya, sain ka man yaon",
    body: "Maghiling nin live na Misa online, mag-atang nin intensyon sa pamibi para sa masunod na selebrasyon, o suportaran an samuyang mga ministeryo.",
    watchLiveCta: "Maghiling nin Live na Misa",
    donateCta: "Magdonar Online",
  },
};
