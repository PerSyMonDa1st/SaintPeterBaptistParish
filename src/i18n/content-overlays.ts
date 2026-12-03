import type { Locale } from "./config";

type LocalizedTriple = {
  en: string;
  tl: string;
  bcl: string;
};

const SEEDED_FUND_OVERLAYS: Record<
  string,
  {
    sourceName: string;
    sourceDescription: string;
    name: LocalizedTriple;
    description: LocalizedTriple;
  }
> = {
  GEN: {
    sourceName: "General Parish Fund",
    sourceDescription: "Day-to-day parish operations",
    name: {
      en: "General Parish Fund",
      tl: "Pangkalahatang Pondo ng Parokya",
      bcl: "Pangkagabsan na Pondo kan Parokya",
    },
    description: {
      en: "Day-to-day parish operations",
      tl: "Pang-araw-araw na operasyon ng parokya",
      bcl: "Aroaldaw na operasyon kan parokya",
    },
  },
  BLDG: {
    sourceName: "Church Building & Maintenance Fund",
    sourceDescription: "Repairs and construction",
    name: {
      en: "Church Building & Maintenance Fund",
      tl: "Pondo sa Gusali at Pagpapanatili ng Simbahan",
      bcl: "Pondo sa Edipisyo asin Pagmantenir kan Simbahan",
    },
    description: {
      en: "Repairs and construction",
      tl: "Mga pagkukumpuni at konstruksyon",
      bcl: "Mga paghirahay asin konstruksyon",
    },
  },
  CARITAS: {
    sourceName: "Caritas / Social Action Fund",
    sourceDescription: "Outreach and relief",
    name: {
      en: "Caritas / Social Action Fund",
      tl: "Pondo ng Caritas / Gawaing Panlipunan",
      bcl: "Pondo kan Caritas / Serbisyong Sosyal",
    },
    description: {
      en: "Outreach and relief",
      tl: "Pagtulong at pagkalinga sa pamayanan",
      bcl: "Pagtabang asin pag-ayuda sa komunidad",
    },
  },
  STIPEND: {
    sourceName: "Mass Stipends & Offerings",
    sourceDescription: "Mass intentions and liturgical stipends",
    name: {
      en: "Mass Stipends & Offerings",
      tl: "Mga Stipend at Handog sa Misa",
      bcl: "Mga Stipend asin Atang sa Misa",
    },
    description: {
      en: "Mass intentions and liturgical stipends",
      tl: "Mga intensyon sa Misa at liturhikal na handog",
      bcl: "Mga intensyon sa Misa asin liturhikal na atang",
    },
  },
};

const SEEDED_MINISTRY_NAMES: Record<string, LocalizedTriple> = {
  "Social Communications & Livestream Ministry": {
    en: "Social Communications & Livestream Ministry",
    tl: "Ministeryo sa Komunikasyong Panlipunan at Livestream",
    bcl: "Ministeryo sa Komunikasyong Sosyal asin Livestream",
  },
  "Extraordinary Ministers of Holy Communion & Lectors": {
    en: "Extraordinary Ministers of Holy Communion & Lectors",
    tl: "Mga Ekstraordinaryong Ministro ng Banal na Komunyon at Lektor",
    bcl: "Mga Ekstraordinaryong Ministro kan Banal na Komunyon asin Lektor",
  },
  "San Pedro Bautista Parish Choir & Sacred Music": {
    en: "St. Peter Baptist Parish Choir & Sacred Music",
    tl: "Koro at Sagradong Musika ng Parokya ni San Pedro Bautista",
    bcl: "Koro asin Sagradong Musika kan Parokya ni San Pedro Bautista",
  },
  "Parish Caritas & Social Action Ministry": {
    en: "Parish Caritas & Social Action Ministry",
    tl: "Ministeryo ng Caritas at Gawaing Panlipunan ng Parokya",
    bcl: "Ministeryo kan Caritas asin Serbisyong Sosyal kan Parokya",
  },
  "Franciscan Parish Youth Ministry": {
    en: "Franciscan Parish Youth Ministry",
    tl: "Pransiskanong Ministeryo ng Kabataan ng Parokya",
    bcl: "Pransiskanong Ministeryo kan mga Hobenes kan Parokya",
  },
  "Catechetical & Family Formation Ministry": {
    en: "Catechetical & Family Formation Ministry",
    tl: "Ministeryo sa Katesismo at Paghubog ng Pamilya",
    bcl: "Ministeryo sa Katesismo asin Pagpabaskog kan Pamilya",
  },
};

const SEEDED_MINISTRY_DESCRIPTIONS: Record<string, LocalizedTriple> = {
  "Handles parish livestream broadcasts, liturgical projection, and parish communications.": {
    en: "Handles parish livestream broadcasts, liturgical projection, and parish communications.",
    tl: "Nangangasiwa sa mga livestream ng Misa, proyeksiyon sa liturhiya, at komunikasyon ng parokya.",
    bcl: "Nag-aasikaso kan mga livestream kan Misa, proyeksiyon sa liturhiya, asin komunikasyon kan parokya.",
  },
  "Proclaims the Word at Sunday and weekday Masses and brings Holy Communion to the homebound.": {
    en: "Proclaims the Word at Sunday and weekday Masses and brings Holy Communion to the homebound.",
    tl: "Nagpapahayag ng Salita ng Diyos tuwing Linggo at karaniwang araw na Misa at nagdadala ng Banal na Komunyon sa mga may-sakit sa tahanan.",
    bcl: "Nagpapahayag kan Tataramon nin Dios sa mga Misa kada Domingo asin aldaw nin semana asin nagdadara nin Banal na Komunyon sa mga may helang sa harong.",
  },
  "Leads congregational song, traditional Tagalog and English hymns, and seasonal solemnities.": {
    en: "Leads congregational song, traditional Tagalog and English hymns, and seasonal solemnities.",
    tl: "Namumuno sa pag-awit ng kapulungan, mga tradisyunal na himno, at mga natatanging pagdiriwang ng liturhiya.",
    bcl: "Nangengenot sa pagkanta kan kongregasyon, mga tradisyonal na himno, asin mga espesyal na selebrasyon sa liturhiya.",
  },
  "Coordinates weekend community pantries, medical missions, and family relief assistance.": {
    en: "Coordinates weekend community pantries, medical missions, and family relief assistance.",
    tl: "Nakikipag-ugnayan para sa mga community pantry tuwing Sabado't Linggo, medical mission, at tulong pampamilya.",
    bcl: "Nag-oorganisar kan mga community pantry kada Sabado asin Domingo, medical mission, asin tabang sa mga pamilya.",
  },
  "Forms young parishioners through monthly taize prayer, service days, and liturgical fellowship.": {
    en: "Forms young parishioners through monthly taize prayer, service days, and liturgical fellowship.",
    tl: "Humuhubog sa mga kabataang parokyano sa pamamagitan ng buwanang panalangin ng Taizé, araw ng paglilingkod, at pakikipagkapwa sa liturhiya.",
    bcl: "Naghuhubog sa mga hoben na parokyano sa paagi nin bulanan na pamibing Taizé, aldaw nin paglilingkod, asin pag-iriba sa liturhiya.",
  },
  "Guides pre-Jordan baptismal seminars, First Communion catechism, and Pre-Cana marriage sessions.": {
    en: "Guides pre-Jordan baptismal seminars, First Communion catechism, and Pre-Cana marriage sessions.",
    tl: "Gumagabay sa mga seminar ng Pre-Jordan para sa binyag, katesismo para sa Unang Komunyon, at mga sesyon ng Pre-Cana bago ang kasal.",
    bcl: "Naggigiya sa mga seminar kan Pre-Jordan para sa bonyag, katesismo para sa Enot na Komunyon, asin mga sesyon kan Pre-Cana bago an kasal.",
  },
};

const SEEDED_BLOG_OVERLAYS: Record<
  string,
  {
    sourceTitle: string;
    sourceExcerpt: string;
    sourceContent: string;
    sourceAuthorName: string;
    title: LocalizedTriple;
    excerpt: LocalizedTriple;
    content: LocalizedTriple;
    authorName: LocalizedTriple;
  }
> = {
  "restoring-our-franciscan-sanctuary-and-parish-commons": {
    sourceTitle: "Church Maintenance & Parish Office Updates in Old Moriones, Ocampo",
    sourceExcerpt:
      "Updates on our ongoing church repair work and how parishioners in Old Moriones and abroad can now request Masses and certificates online.",
    sourceContent:
      "Families across Old Moriones, Ocampo, Camarines Sur and neighboring barangays gather at San Pedro Bautista Parish every week for Sunday Mass, baptisms, weddings, and quiet prayer.\n\nThis year, our Building Committee focused on church roof repairs, stonework maintenance, and keeping the main church comfortable for elderly parishioners and families while making everyday parish requests easier for those working out of town or overseas.\n\nOnline Mass intentions, certificate requests, and verified GCash or bank donations go directly into the same parish records used at our office desk. Whether you drop by after the 7:00 AM Sunday Mass or send a request from abroad, our parish secretaries process every submission with an Official Receipt.",
    sourceAuthorName: "Parish Office & Building Committee",
    title: {
      en: "Church Maintenance & Parish Office Updates in Old Moriones, Ocampo",
      tl: "Pagpapanatili ng Simbahan at mga Balita sa Opisina ng Parokya sa Old Moriones, Ocampo",
      bcl: "Pagmantenir kan Simbahan asin mga Bareta sa Opisina kan Parokya sa Old Moriones, Ocampo",
    },
    excerpt: {
      en: "Updates on our ongoing church repair work and how parishioners in Old Moriones and abroad can now request Masses and certificates online.",
      tl: "Mga ulat tungkol sa patuloy na pagkukumpuni ng simbahan at kung paano makakahiling ng Misa at sertipiko online ang mga parokyano sa Old Moriones at ibang bansa.",
      bcl: "Mga bareta manungod sa padagos na paghirahay kan simbahan asin kun paano makakahagad nin Misa asin sertipiko online an mga parokyano sa Old Moriones asin ibang nasyon.",
    },
    content: {
      en: "Families across Old Moriones, Ocampo, Camarines Sur and neighboring barangays gather at St. Peter Baptist Parish every week for Sunday Mass, baptisms, weddings, and quiet prayer.\n\nThis year, our Building Committee focused on church roof repairs, stonework maintenance, and keeping the main church comfortable for elderly parishioners and families while making everyday parish requests easier for those working out of town or overseas.\n\nOnline Mass intentions, certificate requests, and verified GCash or bank donations go directly into the same parish records used at our office desk. Whether you drop by after the 7:00 AM Sunday Mass or send a request from abroad, our parish secretaries process every submission with an Official Receipt.",
      tl: "Linggo-linggong nagtitipon ang mga pamilya mula sa Old Moriones, Ocampo, Camarines Sur at mga kalapit na barangay sa Parokya ni San Pedro Bautista para sa Misa tuwing Linggo, binyag, kasal, at tahimik na panalangin.\n\nNgayong taon, nakatuon ang aming Komite sa Gusali sa pagkukumpuni ng bubong ng simbahan, pangangalaga sa mga batong pader, at pagpapanatiling maaliwalas ng simbahan para sa mga nakatatanda at pamilya habang pinapadali ang mga transaksyon ng parokya para sa mga nagtatrabaho sa labas ng bayan o sa ibang bansa.\n\nAng mga online na intensyon sa Misa, hiling na sertipiko, at naberipikang donasyon sa GCash o bangko ay direktang pumapasok sa parehong talaan na ginagamit sa aming opisina. Dumaan ka man pagkatapos ng 7:00 AM na Misa sa Linggo o magpadala ng kahilingan mula sa ibang bansa, pinoproseso ng aming mga kalihim ang bawat pagpapasa na may Opisyal na Resibo.",
      bcl: "Kada semana nagtitiripon an mga pamilya hale sa Old Moriones, Ocampo, Camarines Sur asin mga kataid na barangay sa Parokya ni San Pedro Bautista para sa Misa sa Domingo, bonyag, kasal, asin toninong na pamibi.\n\nNgonyan na taon, nagpokus an samuyang Komite sa Edipisyo sa paghirahay kan atop kan simbahan, pagmantenir kan mga gapong lanob, asin pagpadanay na komportable kan simbahan para sa mga gurang asin pamilya mantang pinapadali an mga transaksyon kan parokya para sa mga nagtatrabaho sa luwas kan banwaan o sa ibang nasyon.\n\nAn mga online na intensyon sa Misa, kahagadan nin sertipiko, asin beripikadong donasyon sa GCash o bangko diretsong naglalaog sa parehong rekord na ginagamit sa samuyang opisina. Mag-agi ka man pagkatapos kan 7:00 AM na Misa sa Domingo o magpadara nin kahagadan hale sa ibang nasyon, inaasikaso kan samuyang mga sekretarya an kada pagpasa na may Opisyal na Resibo.",
    },
    authorName: {
      en: "Parish Office & Building Committee",
      tl: "Opisina ng Parokya at Komite sa Gusali",
      bcl: "Opisina kan Parokya asin Komite sa Edipisyo",
    },
  },
  "sunday-reflection-keeping-the-lamp-trimmed-in-daily-life": {
    sourceTitle: "Sunday Reflection: Faithfulness in Ordinary Days",
    sourceExcerpt:
      "A short reflection on quiet family prayer, caring for our neighbors, and living the Gospel beyond Sunday Mass.",
    sourceContent:
      "Most of the Gospel is lived out on ordinary weekdays when nobody is watching: a family member checking on an elderly neighbor in Old Moriones, a lector arriving twenty minutes early to prepare the readings carefully, or someone making room in the pew for a mother carrying a sleeping child.\n\nSupporting our parish means more than envelopes or bank transfers. It is the patient care of our shared church and neighbors so that anyone who walks in tired or worried finds a welcoming community.\n\nThis week, as candles are lit beside the altar for the intentions offered at Mass, set aside five quiet minutes at home to pray by name for a household in our barangay that may be going through a hard week.",
    sourceAuthorName: "Parish Pastoral Reflection",
    title: {
      en: "Sunday Reflection: Faithfulness in Ordinary Days",
      tl: "Pagninilay sa Linggo: Katapatan sa mga Karaniwang Araw",
      bcl: "Paghorop-horop sa Domingo: Kaimbodan sa mga Ordinaryong Aldaw",
    },
    excerpt: {
      en: "A short reflection on quiet family prayer, caring for our neighbors, and living the Gospel beyond Sunday Mass.",
      tl: "Isang maikling pagninilay tungkol sa tahimik na panalangin ng pamilya, pagmamalasakit sa kapwa, at pagsasabuhay ng Mabuting Balita lampas sa Misa ng Linggo.",
      bcl: "Sarong halipot na paghorop-horop manungod sa toninong na pamibi kan pamilya, pagmakulog sa kapwa, asin pagsabuhay kan Ebanghelyo lampas sa Misa kan Domingo.",
    },
    content: {
      en: "Most of the Gospel is lived out on ordinary weekdays when nobody is watching: a family member checking on an elderly neighbor in Old Moriones, a lector arriving twenty minutes early to prepare the readings carefully, or someone making room in the pew for a mother carrying a sleeping child.\n\nSupporting our parish means more than envelopes or bank transfers. It is the patient care of our shared church and neighbors so that anyone who walks in tired or worried finds a welcoming community.\n\nThis week, as candles are lit beside the altar for the intentions offered at Mass, set aside five quiet minutes at home to pray by name for a household in our barangay that may be going through a hard week.",
      tl: "Kadalasan, ang Mabuting Balita ay isinasabuhay sa mga karaniwang araw kapag walang nakatingin: isang kaanak na kumukumusta sa nakatatandang kapitbahay sa Old Moriones, isang lektor na dumarating nang dalawampung minuto nang mas maaga upang paghandaan nang maayos ang mga pagbasa, o isang nagbibigay ng puwesto sa bangko para sa inang may kargang natutulog na sanggol.\n\nAng pagsuporta sa ating parokya ay higit pa sa mga sobre o paglilipat sa bangko. Ito ay ang matiyagang pangangalaga sa ating simbahan at sa ating kapwa upang ang sinumang pumasok na pagod o may dinadala ay makatagpo ng bukas-palad na pamayanan.\n\nNgayong linggo, habang sinisindihan ang mga kandila sa tabi ng altar para sa mga intensyong inialay sa Misa, maglaan ng limang tahimik na minuto sa tahanan upang ipagdasal ayon sa pangalan ang isang pamilya sa ating barangay na dumaraan sa pagsubok.",
      bcl: "Parating isinasabuhay an Ebanghelyo sa mga ordinaryong aldaw kun mayo nin nagheheling: sarong kapamilya na naghihiro sa gurang na kataraid sa Old Moriones, sarong lektor na nag-aabot nin beynte minutos na mas amay tanganing ihanda nin marhay an mga babasahon, o sarong nagtatao nin lugar sa bangko para sa sarong ina na may bitbit na nagtuturog na aki.\n\nAn pagtabang sa satuyang parokya bako sanang mga sobre o paglipat sa bangko. Ini an mapasensiyang pag-ataman sa satuyang simbahan asin sa satuyang mga kataid tanganing an siisay man na maglaog na pagal o may kahaditan makahanap nin maogmang komunidad.\n\nNgonyan na semana, mantang sinisindihan an mga kandila sa kataid kan altar para sa mga intensyon na iinatang sa Misa, magtagama nin limang toninong na minuto sa harong tanganing ipangadyi sa ngaran an sarong pamilya sa satuyang barangay na minaagi sa kasakitan.",
    },
    authorName: {
      en: "Parish Pastoral Reflection",
      tl: "Pagninilay Pastoral ng Parokya",
      bcl: "Paghorop-horop Pastoral kan Parokya",
    },
  },
  "inside-our-saturday-caritas-food-table-and-homebound-visits": {
    sourceTitle: "Inside Our Saturday Caritas Food Table and Homebound Visits",
    sourceExcerpt:
      "Volunteers from Parish Caritas share how monthly pantry gifts sustain forty senior households and homebound parishioners each week.",
    sourceContent:
      "Every Saturday shortly after 6:30 AM, volunteers gather at the Parish Hall in Old Moriones to pack rice, fresh vegetables, and medicine envelopes sorted by barangay zone. Before eight o'clock, teams of two walk nearby lanes to visit elderly parishioners who can no longer climb the church steps.\n\nAlongside Extraordinary Ministers who bring Holy Communion, our Caritas volunteers spend an unhurried twenty minutes listening, checking medicine lists, and noting prayer intentions for Sunday's 9:00 AM Mass.\n\nDesignated donations to the Caritas / Social Action Fund cover these weekly food packs and emergency medical help, recorded under each Official Receipt.",
    sourceAuthorName: "Parish Caritas & Social Action",
    title: {
      en: "Inside Our Saturday Caritas Food Table and Homebound Visits",
      tl: "Sa Loob ng Aming Hapag ng Caritas tuwing Sabado at Pagdalaw sa mga Maysakit",
      bcl: "Sa Laog kan Samuyang Lamesa kan Caritas kada Sabado asin Pagbisita sa mga May Helang",
    },
    excerpt: {
      en: "Volunteers from Parish Caritas share how monthly pantry gifts sustain forty senior households and homebound parishioners each week.",
      tl: "Ibinabahagi ng mga boluntaryo ng Caritas ng Parokya kung paano nakakatulong ang buwanang handog sa pantry sa apatnapung tahanan ng mga nakatatanda at may-sakit bawat linggo.",
      bcl: "Ibinabahagi kan mga boluntaryo kan Caritas kan Parokya kun paano nakakatabang an bulanan na handog sa pantry sa apat na pulong harong kan mga gurang asin may helang kada semana.",
    },
    content: {
      en: "Every Saturday shortly after 6:30 AM, volunteers gather at the Parish Hall in Old Moriones to pack rice, fresh vegetables, and medicine envelopes sorted by barangay zone. Before eight o'clock, teams of two walk nearby lanes to visit elderly parishioners who can no longer climb the church steps.\n\nAlongside Extraordinary Ministers who bring Holy Communion, our Caritas volunteers spend an unhurried twenty minutes listening, checking medicine lists, and noting prayer intentions for Sunday's 9:00 AM Mass.\n\nDesignated donations to the Caritas / Social Action Fund cover these weekly food packs and emergency medical help, recorded under each Official Receipt.",
      tl: "Tuwing Sabado pagkalipas ng 6:30 AM, nagtitipon ang mga boluntaryo sa Bulwagan ng Parokya sa Old Moriones upang magbalot ng bigas, sariwang gulay, at sobre ng gamot na nakahati ayon sa sona ng barangay. Bago mag-alas otso, magkapares na naglalakad ang mga grupo sa mga kalapit na daan upang dalawin ang mga nakatatandang parokyano na hindi na makaakyat sa simbahan.\n\nKasama ang mga Ekstraordinaryong Ministro na nagdadala ng Banal na Komunyon, naglalaan ang aming mga boluntaryo ng Caritas ng dalawampung minutong pakikinig, pagtingin sa listahan ng gamot, at pagtatala ng mga intensyon para sa 9:00 AM na Misa sa Linggo.\n\nAng mga nakatalagang donasyon sa Pondo ng Caritas / Gawaing Panlipunan ang sumasagot sa lingguhang pakete ng pagkain at agarang tulong-medikal, na nakatala sa bawat Opisyal na Resibo.",
      bcl: "Kada Sabado pagkatapos kan 6:30 AM, nagtitiripon an mga boluntaryo sa Bulwagan kan Parokya sa Old Moriones tanganing magbalot nin bagas, preskong gulay, asin sobre nin bulong na nakabanga susog sa sona kan barangay. Bago mag-alas otso, magkaibahan na naglalakaw an mga grupo sa mga kataid na dalan tanganing bisitahon an mga gurang na parokyano na dai na nakakasakat sa simbahan.\n\nKaiba an mga Ekstraordinaryong Ministro na nagdadara nin Banal na Komunyon, nagtatao an samuyang mga boluntaryo kan Caritas nin duwang pulong minuto nin pagdangog, paghiling kan listahan nin bulong, asin pagsurat kan mga intensyon para sa 9:00 AM na Misa sa Domingo.\n\nAn mga nakatalagang donasyon sa Pondo kan Caritas / Serbisyong Sosyal an nagbabayad sa semanal na pakete nin pagkakan asin madaliang tabang-medikal, na nakarekord sa kada Opisyal na Resibo.",
    },
    authorName: {
      en: "Parish Caritas & Social Action",
      tl: "Caritas at Gawaing Panlipunan ng Parokya",
      bcl: "Caritas asin Serbisyong Sosyal kan Parokya",
    },
  },
  "preparing-your-childs-baptism-documents-and-pre-jordan-schedule": {
    sourceTitle: "Preparing Your Child's Baptism: Documents, Godparents & Pre-Jordan Notes",
    sourceExcerpt:
      "A practical guide for parents and ninongs preparing for Infant Baptism at San Pedro Bautista Parish, from PSA scans to Saturday seminars.",
    sourceContent:
      "Welcoming a child into the Church through Baptism is one of the happiest mornings a family spends at church. To help parents spend less time lining up for paperwork, our Catechetical Ministry has listed everything you need before your preferred Sunday slot.\n\nBefore submitting the online sacramental form, prepare a clear scan or photo of your child's PSA Birth Certificate (or local civil registry copy for newborns) and the parents' marriage contract if applicable. Choose godparents who are practicing Catholics ready to walk alongside your child in faith.\n\nOnce you submit your preferred date, our parish secretary checks the parish schedule and updates your tracking code with your confirmation and Pre-Jordan seminar time.",
    sourceAuthorName: "Catechetical & Family Formation",
    title: {
      en: "Preparing Your Child's Baptism: Documents, Godparents & Pre-Jordan Notes",
      tl: "Paghahanda sa Binyag ng Inyong Anak: Mga Dokumento, Ninong/Ninang at Pre-Jordan",
      bcl: "Pag-andam sa Bonyag kan Saindong Aki: Mga Dokumento, Ninong/Ninang asin Pre-Jordan",
    },
    excerpt: {
      en: "A practical guide for parents and ninongs preparing for Infant Baptism at St. Peter Baptist Parish, from PSA scans to Saturday seminars.",
      tl: "Praktikal na gabay para sa mga magulang at ninong/ninang na naghahanda sa Binyag ng Sanggol sa Parokya ni San Pedro Bautista, mula sa PSA scan hanggang seminar tuwing Sabado.",
      bcl: "Praktikal na giya para sa mga magurang asin ninong/ninang na nag-aandam sa Bonyag kan Omboy sa Parokya ni San Pedro Bautista, poon sa PSA scan sagkod seminar kada Sabado.",
    },
    content: {
      en: "Welcoming a child into the Church through Baptism is one of the happiest mornings a family spends at church. To help parents spend less time lining up for paperwork, our Catechetical Ministry has listed everything you need before your preferred Sunday slot.\n\nBefore submitting the online sacramental form, prepare a clear scan or photo of your child's PSA Birth Certificate (or local civil registry copy for newborns) and the parents' marriage contract if applicable. Choose godparents who are practicing Catholics ready to walk alongside your child in faith.\n\nOnce you submit your preferred date, our parish secretary checks the parish schedule and updates your tracking code with your confirmation and Pre-Jordan seminar time.",
      tl: "Ang pagtanggap sa isang bata sa Simbahan sa pamamagitan ng Binyag ay isa sa pinakamasayang umaga ng pamilya sa simbahan. Upang mabawasan ang paghihintay sa mga papeles, inilista ng aming Ministeryo sa Katesismo ang lahat ng kakailanganin bago ang inyong napiling Linggo.\n\nBago ipasa ang online na pormularyo ng sakramento, maghanda ng malinaw na scan o larawan ng PSA Birth Certificate ng bata (o kopya mula sa local civil registry para sa bagong silang) at kontrata ng kasal ng mga magulang kung naaangkop. Pumili ng mga ninong at ninang na nagsasabuhay ng pananampalatayang Katoliko na handang gumabay sa bata.\n\nKapag naipasa na ang nais na petsa, susuriin ng aming kalihim ang iskedyul ng parokya at ia-update ang iyong tracking code para sa kumpirmasyon at oras ng seminar sa Pre-Jordan.",
      bcl: "An pag-ako sa sarong aki sa Simbahan sa paagi kan Bonyag saro sa pinakamaogmang aga kan pamilya sa simbahan. Tanganing mabawasan an paghalat sa mga papeles, ilinista kan samuyang Ministeryo sa Katesismo an gabos na kaipo bago an saindong napiling Domingo.\n\nBago ipasa an online na pormularyo nin sakramento, mag-andam nin malinaw na scan o ritrato kan PSA Birth Certificate kan aki (o kopya hale sa local civil registry para sa bagong aki) asin kontrata nin kasal kan mga magurang kun aplikable. Magpili nin mga ninong asin ninang na nagsasabuhay kan pagtubod Katoliko na andam maggiya sa aki.\n\nPagkatapos maipasa an gustong petsa, susurion kan samuyang sekretarya an iskedyul kan parokya asin ia-update an saimong tracking code para sa kumpirmasyon asin oras kan seminar sa Pre-Jordan.",
    },
    authorName: {
      en: "Catechetical & Family Formation",
      tl: "Katesismo at Paghubog ng Pamilya",
      bcl: "Katesismo asin Pagpabaskog kan Pamilya",
    },
  },
};

const SEEDED_MASS_TITLES: Record<string, LocalizedTriple> = {
  "Sunday Morning Mass": {
    en: "Sunday Morning Mass",
    tl: "Pang-umagang Misa sa Linggo",
    bcl: "Pang-agang Misa sa Domingo",
  },
  "Sunday Fiesta Livestreamed Mass": {
    en: "Sunday Fiesta Livestreamed Mass",
    tl: "Live na Misa sa Linggo",
    bcl: "Live na Misa sa Domingo",
  },
  "Sunday Evening Mass": {
    en: "Sunday Evening Mass",
    tl: "Panggabing Misa sa Linggo",
    bcl: "Pangbangging Misa sa Domingo",
  },
};

const SEEDED_FACILITY_NAMES: Record<string, LocalizedTriple> = {
  "Main Church": {
    en: "Main Church",
    tl: "Punong Simbahan",
    bcl: "Pangenot na Simbahan",
  },
  "Parish Hall": {
    en: "Parish Hall",
    tl: "Bulwagan ng Parokya",
    bcl: "Bulwagan kan Parokya",
  },
  "Adoration Chapel": {
    en: "Adoration Chapel",
    tl: "Kapilya ng Adorasyon",
    bcl: "Kapilya nin Adorasyon",
  },
};

const SEEDED_PRIEST_TERM_START: Record<string, LocalizedTriple> = {
  "Current Assignment": {
    en: "Current Assignment",
    tl: "Kasalukuyang Destino",
    bcl: "Presenteng Destino",
  },
};

const SEEDED_PRIEST_BIOS: Record<string, LocalizedTriple> = {
  "Currently serving as Parish Priest of San Pedro Bautista Parish in Barangay Old Moriones, Ocampo, Camarines Sur under the Roman Catholic Archdiocese of Caceres.": {
    en: "Currently serving as Parish Priest of St. Peter Baptist Parish in Barangay Old Moriones, Ocampo, Camarines Sur under the Roman Catholic Archdiocese of Caceres.",
    tl: "Kasalukuyang naglilingkod bilang Kura Paroko ng Parokya ni San Pedro Bautista sa Barangay Old Moriones, Ocampo, Camarines Sur sa ilalim ng Arkidiyosesis ng Caceres.",
    bcl: "Ngonyan naglilingkod bilang Kura Paroko kan Parokya ni San Pedro Bautista sa Barangay Old Moriones, Ocampo, Camarines Sur sa irarom kan Arkidiyosesis nin Caceres.",
  },
};

export function localizeFundName(name: string, locale: Locale, code?: string): string {
  const trimmed = name.trim();
  if (code) {
    const byCode = SEEDED_FUND_OVERLAYS[code.toUpperCase()];
    if (byCode && trimmed === byCode.sourceName) {
      return byCode.name[locale];
    }
  }
  for (const entry of Object.values(SEEDED_FUND_OVERLAYS)) {
    if (trimmed === entry.sourceName) {
      return entry.name[locale];
    }
  }
  return name;
}

export function localizeFund<
  T extends { code?: string; name: string; description?: string | null },
>(fund: T, locale: Locale): T {
  const trimmedName = fund.name.trim();
  const trimmedDesc = fund.description?.trim() ?? null;
  const entry = fund.code ? SEEDED_FUND_OVERLAYS[fund.code.toUpperCase()] : undefined;

  const nextName =
    entry && trimmedName === entry.sourceName
      ? entry.name[locale]
      : localizeFundName(fund.name, locale, fund.code);

  let nextDesc = fund.description;
  if (entry && trimmedDesc && trimmedDesc === entry.sourceDescription) {
    nextDesc = entry.description[locale];
  } else if (trimmedDesc) {
    for (const candidate of Object.values(SEEDED_FUND_OVERLAYS)) {
      if (trimmedDesc === candidate.sourceDescription) {
        nextDesc = candidate.description[locale];
        break;
      }
    }
  }

  if (nextName === fund.name && nextDesc === fund.description) {
    return fund;
  }
  return { ...fund, name: nextName, description: nextDesc };
}

export function localizeMinistry<
  T extends { name: string; description: string | null },
>(ministry: T, locale: Locale): T {
  const nameMatch = SEEDED_MINISTRY_NAMES[ministry.name.trim()];
  const descMatch = ministry.description
    ? SEEDED_MINISTRY_DESCRIPTIONS[ministry.description.trim()]
    : undefined;

  if (!nameMatch && !descMatch) {
    return ministry;
  }

  return {
    ...ministry,
    name: nameMatch ? nameMatch[locale] : ministry.name,
    description: descMatch ? descMatch[locale] : ministry.description,
  };
}

export function localizeBlogPost<
  T extends {
    slug: string;
    title: string;
    excerpt: string;
    authorName: string;
    content?: string;
  },
>(post: T, locale: Locale): T {
  const entry = SEEDED_BLOG_OVERLAYS[post.slug];
  if (!entry) return post;

  const nextTitle =
    post.title.trim() === entry.sourceTitle ? entry.title[locale] : post.title;
  const nextExcerpt =
    post.excerpt.trim() === entry.sourceExcerpt ? entry.excerpt[locale] : post.excerpt;
  const nextAuthor =
    post.authorName.trim() === entry.sourceAuthorName
      ? entry.authorName[locale]
      : post.authorName;
  const nextContent =
    typeof post.content === "string" && post.content.trim() === entry.sourceContent
      ? entry.content[locale]
      : post.content;

  return {
    ...post,
    title: nextTitle,
    excerpt: nextExcerpt,
    authorName: nextAuthor,
    ...(typeof post.content === "string" ? { content: nextContent } : {}),
  };
}

export function localizeMassScheduleTitle(title: string, locale: Locale): string {
  const match = SEEDED_MASS_TITLES[title.trim()];
  return match ? match[locale] : title;
}

export function localizeFacilityName(name: string, locale: Locale): string {
  const match = SEEDED_FACILITY_NAMES[name.trim()];
  return match ? match[locale] : name;
}

export function localizePriestTermStart(termStart: string, locale: Locale): string {
  const match = SEEDED_PRIEST_TERM_START[termStart.trim()];
  return match ? match[locale] : termStart;
}

export function localizePriestBio(bio: string | null, locale: Locale): string | null {
  if (!bio) return bio;
  const match = SEEDED_PRIEST_BIOS[bio.trim()];
  return match ? match[locale] : bio;
}

export function localizeBroadcastPlatform(platform: string): string {
  const upper = platform.trim().toUpperCase();
  if (upper === "YOUTUBE") return "YouTube";
  if (upper === "FACEBOOK") return "Facebook";
  return platform;
}
