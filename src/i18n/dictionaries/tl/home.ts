import type { DeepString } from "../../types";
import type { enHome } from "../en/home";

export const tlHome: DeepString<typeof enHome> = {
  hero: {
    imageAlt: "Nasikatan ng araw na mga arko at upuang kahoy sa loob ng Parokya ni San Pedro Bautista",
    liveNowBadge: "Live Ngayon",
    watchLiveLink: "Manood ng Live",
    eyebrow: "Arkidiyosesis ng Caceres",
    title: "Maligayang Pagdating sa Parokya ni San Pedro Bautista",
    subtitle: "Makiisa sa live na Misa, mag-alay ng intensyon, o magpareserba ng sakramento online.",
    massScheduleCta: "Iskedyul ng Misa",
    watchLiveCta: "Manood ng Live na Misa",
    offerIntentionCta: "Mag-alay ng Intensyon sa Misa",
    sundayMassLabel: "Misa sa Linggo",
    defaultMassSchedule: "Mga Misa tuwing Linggo at Karaniwang Araw (Oras sa Pilipinas)",
    upcomingSpecialLabel: "Paparating",
    onlineDonationsLabel: "Mga Online na Donasyon",
    onlineDonationsValue: "GCash, QR Ph at Opisyal na Resibo",
    alreadySubmittedLabel: "Nakapagpadala na ba?",
    trackCta: "Suriin ang Hiling o Resibo",
    scrollAriaLabel: "Mag-scroll sa lingguhang iskedyul ng Misa",
  },
  marquee: {
    ariaLabel: "Mga ministeryo at serbisyo ng parokya",
    items: [
      "Old Moriones, Ocampo, Camarines Sur",
      "Mga Misa tuwing Linggo at Karaniwang Araw",
      "Mga Online na Donasyon (GCash at QR Ph)",
      "Binyag, Kasal at Hiling na Sertipiko",
      "Opisyal na Resibo ng Parokya",
      "Live na Misa sa YouTube at Facebook",
      "Walk-In at Online na Opisina ng Parokya",
    ],
    pauseAriaLabel: "Ihinto ang marquee ng mga serbisyo",
    resumeAriaLabel: "Ipagpatuloy ang marquee ng mga serbisyo",
    pauseLabel: "Ihinto",
    playLabel: "I-play",
  },
  massSpread: {
    eyebrow: "Mga Oras ng Misa",
    title: "Lingguhang Iskedyul ng Misa",
    descriptionBeforePht:
      "Makiisa sa amin sa simbahan sa Old Moriones, Ocampo, Camarines Sur o magdasal kasama namin online. Lahat ng iskedyul ay nasa ",
    descriptionPht: "Oras sa Pilipinas (PHT)",
    descriptionAfterPht: ".",
    altarImageAlt:
      "Mga nakasinding kandila sa altar sa mga tansong kandelero sa hinabing lino",
    altarCaption:
      "Mag-alay ng intensyon sa Misa para sa pasasalamat, pagpapagaling, o yumaong mahal sa buhay.",
    offerIntentionCta: "Mag-alay ng Intensyon sa Misa",
    watchLiveCta: "Manood ng Live na Misa",
    filterAriaLabel: "Salain ang mga iskedyul ng Misa ayon sa araw",
    tabs: {
      all: "Lahat ng Misa",
      sunday: "Linggo",
      weekday: "Lunes–Biyernes at Sabado",
    },
    countSingular: "{count} nakaiskedyul na Misa",
    countPlural: "{count} nakaiskedyul na Misa",
    emptyInitial: "Lalabas dito ang mga lingguhang iskedyul kapag nai-update na ng Opisina ng Parokya.",
    emptyFiltered: "Wala pang nakalistang Misa para sa araw na ito.",
    specialLabel: "Espesyal",
    livestreamedBadge: "May Livestream",
    intentionsCardTitle: "Mga Intensyon sa Misa",
    intentionsCardBody:
      "Magpadala ng intensyon para sa pasasalamat, kaluluwa, pagpapagaling, o anibersaryo online anumang oras. Ang mga nakumpirmang pangalan ay isinasama sa talaan ng intensyon ng Misa.",
    officeDeskTitle: "Desk ng Opisina ng Parokya",
    officeDeskBody:
      "Mas gusto bang magpasa nang personal? Bumisita sa opisina ng parokya bago o pagkatapos ng Misa.",
    scheduleIntentionCta: "Magtakda ng Intensyon sa Misa",
  },
  journalAndMinistries: {
    eyebrow: "Mga Buletin at Pagninilay ng Parokya",
    title: "Mga Kuwento mula sa Aming Parokya",
    viewAllBulletins: "Basahin lahat ng buletin ng parokya",
    readArticle: "Basahin ang artikulo",
    ministriesEyebrow: "Mga Aktibong Organisasyon ng Parokya",
    ministriesTitle: "Maglingkod kasama ang aming mga ministeryo",
    ministriesBody:
      "Sumali sa koro, Caritas, kabataan, o grupo ng mga katekista na naglilingkod sa Old Moriones, Ocampo, at mga kalapit na barangay bawat linggo.",
    exploreMinistries: "Tuklasin ang Lahat ng Ministeryo",
  },
  servicesBento: {
    eyebrow: "Mga Serbisyo ng Opisina ng Parokya",
    title: "Mga Online na Serbisyo at Desk ng Parokya",
    subtitle:
      "Ang mga online na kahilingan, donasyon, at pagpapareserba ay direktang pumapasok sa parehong talaan na ginagamit ng opisina ng parokya araw-araw.",
    giving: {
      courtyardImageAlt:
        "Nasikatan ng araw na arkadang bato at bukas na pintuang kahoy ng parokya",
      badge: "Mga Online na Donasyon",
      channelsButton: "Mga paraan ng pagbibigay",
      dialogEyebrow: "Mga Opisyal na Daluyan ng Parokya",
      dialogTitle: "Mga paraan upang suportahan ang parokya",
      channels: [
        {
          title: "GCash Express Send (0994 301 6583)",
          detail:
            "Magpadala nang direkta gamit ang GCash at i-upload ang screenshot ng kumpirmasyon para sa Opisyal na Resibo.",
        },
        {
          title: "MariBank · InstaPay / QR Ph",
          detail:
            "I-scan ang aming QR code ng parokya mula sa MariBank, GCash, Maya, BDO, BPI, LandBank, o alinmang InstaPay bank app.",
        },
        {
          title: "Regular na Buwanang Pangako",
          detail:
            "Magtakda ng lingguhan, buwanan, kada tatlong buwan, o taunang suporta para sa parokya, pagpapanatili, o Caritas.",
        },
        {
          title: "Opisyal na Resibo ng Parokya",
          detail:
            "Bawat nakumpirmang donasyon sa PHP ay may nada-download na PDF na resibo na may QR beripikasyon.",
        },
      ],
      dialogCta: "Pumunta sa Online na Donasyon",
      headline: "Suportahan ang buhay-parokya, pangangalaga sa simbahan, at Caritas",
      body: "Magbigay sa pamamagitan ng GCash, MariBank QR Ph, bank transfer, o regular na buwanang pangako. Bawat nakumpirmang donasyon ay nakakatanggap ng Opisyal na Resibo sa PHP.",
      cta: "Magbigay Online",
    },
    sacraments: {
      eyebrow: "Mga Sakramento at Sertipiko",
      title: "Mga Sakramento at Sertipiko",
      body: "Magpareserba ng Binyag, Kasal, Kumpil, Libing, o Pagpapahid sa Maysakit, o humiling ng sertipikadong katibayan online.",
      cta: "Humiling ng sakramento o sertipiko",
      note: "Pribadong pag-upload ng dokumento",
    },
    facilities: {
      eyebrow: "Simbahan at Bulwagan ng Parokya",
      title: "Mga Kaganapan at Bulwagan",
      body: "Tingnan ang mga paparating na kaganapan ng parokya at magpareserba ng Punong Simbahan, Bulwagan ng Parokya, o Kapilya ng Adorasyon.",
      cta: "Tingnan ang kalendaryo at magpareserba",
      note: "Sinusuri ng kawani ng opisina",
    },
    quickTrack: {
      eyebrow: "Suriin ang Iyong Hiling",
      title: "Suriin ang Hiling o Opisyal na Resibo",
      body: "Ilagay ang iyong tracking code upang makita ang pag-apruba o i-download ang iyong Opisyal na Resibo PDF.",
      placeholder: "Ilagay ang code (SPBP-XXXX-XXXX-XXXX-XXXX)",
      ariaLabel: "Tracking code",
      submit: "Suriin ang Estado",
      checking: "Sinusuri...",
    },
  },
  trustAccordion: {
    eyebrow: "Mga Karaniwang Tanong",
    title: "Paano Gumagana Online ang Opisina ng Parokya",
    body: "Nakatira ka man sa Old Moriones, Ocampo o nagtatrabaho sa ibang bansa, ang iyong mga online na kahilingan ay inaasikaso ng parehong kawani na naglilingkod sa mga walk-in na pamilya.",
    verifyLink: "Mag-beripika ng Opisyal na Resibo o Tracking Code",
    faqs: [
      {
        id: "no-login",
        question: "Kailangan bang gumawa ng account o password ng mga parokyano?",
        answer:
          "Hindi. Maaari kang humiling ng intensyon sa Misa, magpareserba ng sakramento o sertipiko, magpareserba ng bulwagan, o magpadala ng donasyon nang hindi gumagawa ng account. Bawat pagpapasa ay nagbibigay ng tracking code para masuri ang update anumang oras.",
      },
      {
        id: "payments",
        question: "Paano bineberipika ang mga paglilipat sa GCash at QR Ph?",
        answer:
          "Ipadala ang iyong alay sa pamamagitan ng GCash o ng aming MariBank InstaPay / QR Ph code at ilakip ang screenshot sa pahina ng Magbigay. Bineberipika ng opisina ng parokya ang mga paglilipat sa oras ng opisina, at pagkatapos ay maaari mong i-download ang iyong Opisyal na Resibo PDF.",
      },
      {
        id: "privacy",
        question: "Pinapanatili bang pribado ang mga dokumentong sakramental at talaan ng PSA?",
        answer:
          "Oo. Ang mga na-upload na sertipiko ng PSA at balidong ID ay nakaimbak nang ligtas at tanging mga awtorisadong kawani lamang ng parokya na nag-aasikaso ng iyong kahilingan ang makakakita.",
      },
      {
        id: "offline-sync",
        question: "Maaari pa rin bang bumisita nang personal sa opisina ng parokya?",
        answer:
          "Oo. Ang aming opisina ng parokya sa Old Moriones, Ocampo ay naglilingkod sa mga walk-in na parokyano araw-araw, kahit na walang internet. Ang mga walk-in na resibo at pagpapareserba ay awtomatikong nagsi-sync kapag bumalik ang koneksyon.",
      },
    ],
  },
  closingBand: {
    imageAlt: "Mga nakahilerang kandila sa loob ng makasaysayang kapilya sa dapithapon",
    eyebrow: "Parokya ni San Pedro Bautista, Old Moriones, Ocampo",
    title: "Magdasal kasama ang aming parokya, saan ka man naroroon",
    body: "Manood ng live na Misa online, mag-alay ng intensyon sa panalangin para sa susunod na pagdiriwang, o suportahan ang aming mga ministeryo.",
    watchLiveCta: "Manood ng Live na Misa",
    donateCta: "Magbigay Online",
  },
};
