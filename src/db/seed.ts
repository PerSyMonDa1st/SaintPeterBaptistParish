import { getDb, getPool } from "@/db";
import { staffUsers } from "@/db/schema/auth";
import { facilities, ministries } from "@/db/schema/base-lookup";
import { blogPosts } from "@/db/schema/blogs";
import { funds } from "@/db/schema/finance";
import { massSchedules } from "@/db/schema/masses";
import { parishPriests } from "@/db/schema/priests";
import { hashPassword } from "@/lib/auth/password";
import { getEnv } from "@/lib/env";

const SEED_IDS = {
  funds: {
    GEN: "01900000-0000-7000-8000-000000000001",
    BLDG: "01900000-0000-7000-8000-000000000002",
    CARITAS: "01900000-0000-7000-8000-000000000003",
    STIPEND: "01900000-0000-7000-8000-000000000004",
  },
  facilities: {
    mainChurch: "01900000-0000-7000-8000-000000000011",
    parishHall: "01900000-0000-7000-8000-000000000012",
    adorationChapel: "01900000-0000-7000-8000-000000000013",
  },
  ministry: {
    socCom: "01900000-0000-7000-8000-000000000021",
    emhcLectors: "01900000-0000-7000-8000-000000000022",
    choirMusic: "01900000-0000-7000-8000-000000000023",
    caritasAction: "01900000-0000-7000-8000-000000000024",
    franciscanYouth: "01900000-0000-7000-8000-000000000025",
    catechetical: "01900000-0000-7000-8000-000000000026",
  },
  blogs: {
    stoneAndLight: "01900000-0000-7000-8000-000000000051",
    sundayGospelStewardship: "01900000-0000-7000-8000-000000000052",
    caritasCommunityKitchen: "01900000-0000-7000-8000-000000000053",
    baptismPreparationGuide: "01900000-0000-7000-8000-000000000054",
  },
  massSchedules: {
    sundayMorning: "01900000-0000-7000-8000-000000000031",
    sundayFiesta: "01900000-0000-7000-8000-000000000032",
    sundayEvening: "01900000-0000-7000-8000-000000000033",
  },
  priests: {
    frEmmanuelMojica: "01900000-0000-7000-8000-000000000061",
  },
  superAdmin: "01900000-0000-7000-8000-000000000099",
} as const;

export function resolveSeedAdminPassword(
  nodeEnv: string,
  rawPassword: string | undefined,
  allowInsecureDefaults = false
): string {
  const trimmed = rawPassword?.trim() ?? "";
  if (nodeEnv === "production" && !allowInsecureDefaults) {
    if (
      !trimmed ||
      trimmed === "ChangeMe123!" ||
      /replace/i.test(trimmed) ||
      trimmed.length < 12
    ) {
      throw new Error(
        "SEED_ADMIN_PASSWORD must be set to a strong non-default password (>= 12 chars) in production."
      );
    }
    return trimmed;
  }
  return trimmed || "ChangeMe123!";
}

async function seed() {
  const env = getEnv();
  const db = getDb();
  const originNode = env.NODE_ORIGIN;

  const defaultFunds = [
    { id: SEED_IDS.funds.GEN, code: "GEN", name: "General Parish Fund", description: "Day-to-day parish operations" },
    { id: SEED_IDS.funds.BLDG, code: "BLDG", name: "Church Building & Maintenance Fund", description: "Repairs and construction" },
    { id: SEED_IDS.funds.CARITAS, code: "CARITAS", name: "Caritas / Social Action Fund", description: "Outreach and relief" },
    { id: SEED_IDS.funds.STIPEND, code: "STIPEND", name: "Mass Stipends & Offerings", description: "Mass intentions and liturgical stipends" },
  ];

  for (const f of defaultFunds) {
    await db
      .insert(funds)
      .values({ ...f, isPublicGivingEnabled: true, isActive: true, originNode })
      .onConflictDoNothing({ target: funds.code });
  }

  const defaultFacilities = [
    { id: SEED_IDS.facilities.mainChurch, name: "Main Church", capacity: 600, suggestedFeeCentavos: 0 },
    { id: SEED_IDS.facilities.parishHall, name: "Parish Hall", capacity: 200, suggestedFeeCentavos: 300000 },
    { id: SEED_IDS.facilities.adorationChapel, name: "Adoration Chapel", capacity: 60, suggestedFeeCentavos: 0 },
  ];

  for (const fac of defaultFacilities) {
    await db
      .insert(facilities)
      .values({ ...fac, isPublicBookable: true, isActive: true, originNode })
      .onConflictDoNothing({ target: facilities.name });
  }

  const defaultMinistries = [
    {
      id: SEED_IDS.ministry.socCom,
      name: "Social Communications & Livestream Ministry",
      category: "LITURGICAL",
      description: "Handles parish livestream broadcasts, liturgical projection, and parish communications.",
    },
    {
      id: SEED_IDS.ministry.emhcLectors,
      name: "Extraordinary Ministers of Holy Communion & Lectors",
      category: "LITURGICAL",
      description: "Proclaims the Word at Sunday and weekday Masses and brings Holy Communion to the homebound.",
    },
    {
      id: SEED_IDS.ministry.choirMusic,
      name: "San Pedro Bautista Parish Choir & Sacred Music",
      category: "LITURGICAL",
      description: "Leads congregational song, traditional Tagalog and English hymns, and seasonal solemnities.",
    },
    {
      id: SEED_IDS.ministry.caritasAction,
      name: "Parish Caritas & Social Action Ministry",
      category: "SOCIAL_ACTION",
      description: "Coordinates weekend community pantries, medical missions, and family relief assistance.",
    },
    {
      id: SEED_IDS.ministry.franciscanYouth,
      name: "Franciscan Parish Youth Ministry",
      category: "YOUTH",
      description: "Forms young parishioners through monthly taize prayer, service days, and liturgical fellowship.",
    },
    {
      id: SEED_IDS.ministry.catechetical,
      name: "Catechetical & Family Formation Ministry",
      category: "FORMATION",
      description: "Guides pre-Jordan baptismal seminars, First Communion catechism, and Pre-Cana marriage sessions.",
    },
  ];

  for (const m of defaultMinistries) {
    await db
      .insert(ministries)
      .values({ ...m, isActive: true, originNode })
      .onConflictDoNothing({ target: ministries.name });
  }

  await db
    .insert(massSchedules)
    .values([
      {
        id: SEED_IDS.massSchedules.sundayMorning,
        title: "Sunday Morning Mass",
        dayOfWeek: 0,
        startTimePht: "07:00:00",
        language: "Tagalog",
        isLivestreamed: false,
        originNode,
      },
      {
        id: SEED_IDS.massSchedules.sundayFiesta,
        title: "Sunday Fiesta Livestreamed Mass",
        dayOfWeek: 0,
        startTimePht: "09:00:00",
        language: "Bilingual",
        isLivestreamed: true,
        originNode,
      },
      {
        id: SEED_IDS.massSchedules.sundayEvening,
        title: "Sunday Evening Mass",
        dayOfWeek: 0,
        startTimePht: "18:00:00",
        language: "English",
        isLivestreamed: false,
        originNode,
      },
    ])
    .onConflictDoNothing({ target: massSchedules.id });

  const adminPass = resolveSeedAdminPassword(
    env.NODE_ENV,
    process.env.SEED_ADMIN_PASSWORD,
    process.env.ALLOW_INSECURE_DEV_DEFAULTS === "true"
  );
  await db
    .insert(staffUsers)
    .values({
      id: SEED_IDS.superAdmin,
      email: "admin@spbp.local",
      fullName: "SPBP Super Admin",
      passwordHash: await hashPassword(adminPass),
      role: "SUPER_ADMIN",
      originNode,
    })
    .onConflictDoNothing({ target: staffUsers.email });

  const now = new Date();
  const defaultBlogs = [
    {
      id: SEED_IDS.blogs.stoneAndLight,
      slug: "restoring-our-franciscan-sanctuary-and-parish-commons",
      title: "Church Maintenance & Parish Office Updates in Old Moriones, Ocampo",
      category: "PARISH_NEWS",
      excerpt:
        "Updates on our ongoing church repair work and how parishioners in Old Moriones and abroad can now request Masses and certificates online.",
      content:
        "Families across Old Moriones, Ocampo, Camarines Sur and neighboring barangays gather at San Pedro Bautista Parish every week for Sunday Mass, baptisms, weddings, and quiet prayer.\n\nThis year, our Building Committee focused on church roof repairs, stonework maintenance, and keeping the main church comfortable for elderly parishioners and families while making everyday parish requests easier for those working out of town or overseas.\n\nOnline Mass intentions, certificate requests, and verified GCash or bank donations go directly into the same parish records used at our office desk. Whether you drop by after the 7:00 AM Sunday Mass or send a request from abroad, our parish secretaries process every submission with an Official Receipt.",
      coverImage: "/images/hero-sanctuary.jpg",
      authorName: "Parish Office & Building Committee",
      status: "PUBLISHED",
      publishedAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
      authorId: SEED_IDS.superAdmin,
      originNode,
    },
    {
      id: SEED_IDS.blogs.sundayGospelStewardship,
      slug: "sunday-reflection-keeping-the-lamp-trimmed-in-daily-life",
      title: "Sunday Reflection: Faithfulness in Ordinary Days",
      category: "HOMILY",
      excerpt:
        "A short reflection on quiet family prayer, caring for our neighbors, and living the Gospel beyond Sunday Mass.",
      content:
        "Most of the Gospel is lived out on ordinary weekdays when nobody is watching: a family member checking on an elderly neighbor in Old Moriones, a lector arriving twenty minutes early to prepare the readings carefully, or someone making room in the pew for a mother carrying a sleeping child.\n\nSupporting our parish means more than envelopes or bank transfers. It is the patient care of our shared church and neighbors so that anyone who walks in tired or worried finds a welcoming community.\n\nThis week, as candles are lit beside the altar for the intentions offered at Mass, set aside five quiet minutes at home to pray by name for a household in our barangay that may be going through a hard week.",
      coverImage: "/images/liturgy-altar.jpg",
      authorName: "Parish Pastoral Reflection",
      status: "PUBLISHED",
      publishedAt: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000),
      authorId: SEED_IDS.superAdmin,
      originNode,
    },
    {
      id: SEED_IDS.blogs.caritasCommunityKitchen,
      slug: "inside-our-saturday-caritas-food-table-and-homebound-visits",
      title: "Inside Our Saturday Caritas Food Table and Homebound Visits",
      category: "MINISTRY_STORY",
      excerpt:
        "Volunteers from Parish Caritas share how monthly pantry gifts sustain forty senior households and homebound parishioners each week.",
      content:
        "Every Saturday shortly after 6:30 AM, volunteers gather at the Parish Hall in Old Moriones to pack rice, fresh vegetables, and medicine envelopes sorted by barangay zone. Before eight o'clock, teams of two walk nearby lanes to visit elderly parishioners who can no longer climb the church steps.\n\nAlongside Extraordinary Ministers who bring Holy Communion, our Caritas volunteers spend an unhurried twenty minutes listening, checking medicine lists, and noting prayer intentions for Sunday's 9:00 AM Mass.\n\nDesignated donations to the Caritas / Social Action Fund cover these weekly food packs and emergency medical help, recorded under each Official Receipt.",
      coverImage: "/images/parish-courtyard.jpg",
      authorName: "Parish Caritas & Social Action",
      status: "PUBLISHED",
      publishedAt: new Date(now.getTime() - 9 * 24 * 60 * 60 * 1000),
      authorId: SEED_IDS.superAdmin,
      originNode,
    },
    {
      id: SEED_IDS.blogs.baptismPreparationGuide,
      slug: "preparing-your-childs-baptism-documents-and-pre-jordan-schedule",
      title: "Preparing Your Child's Baptism: Documents, Godparents & Pre-Jordan Notes",
      category: "FORMATION",
      excerpt:
        "A practical guide for parents and ninongs preparing for Infant Baptism at San Pedro Bautista Parish, from PSA scans to Saturday seminars.",
      content:
        "Welcoming a child into the Church through Baptism is one of the happiest mornings a family spends at church. To help parents spend less time lining up for paperwork, our Catechetical Ministry has listed everything you need before your preferred Sunday slot.\n\nBefore submitting the online sacramental form, prepare a clear scan or photo of your child's PSA Birth Certificate (or local civil registry copy for newborns) and the parents' marriage contract if applicable. Choose godparents who are practicing Catholics ready to walk alongside your child in faith.\n\nOnce you submit your preferred date, our parish secretary checks the parish schedule and updates your tracking code with your confirmation and Pre-Jordan seminar time.",
      coverImage: "/images/chapel-evening.jpg",
      authorName: "Catechetical & Family Formation",
      status: "PUBLISHED",
      publishedAt: new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000),
      authorId: SEED_IDS.superAdmin,
      originNode,
    },
  ];

  for (const post of defaultBlogs) {
    await db
      .insert(blogPosts)
      .values(post)
      .onConflictDoUpdate({
        target: blogPosts.id,
        set: {
          title: post.title,
          category: post.category,
          excerpt: post.excerpt,
          content: post.content,
          authorName: post.authorName,
          coverImage: post.coverImage,
        },
      });
  }

  await db
    .insert(parishPriests)
    .values({
      id: SEED_IDS.priests.frEmmanuelMojica,
      honorific: "Rev. Fr.",
      fullName: "Emmanuel G. Mojica",
      clergyRole: "PARISH_PRIEST",
      assignmentStatus: "CURRENT",
      termStart: "Current Assignment",
      termEnd: null,
      ordinationYear: null,
      portraitUrl: null,
      bio: "Currently serving as Parish Priest of San Pedro Bautista Parish in Barangay Old Moriones, Ocampo, Camarines Sur under the Roman Catholic Archdiocese of Caceres.",
      motto: null,
      sortOrder: 1,
      staffUserId: null,
      originNode,
    })
    .onConflictDoNothing({ target: parishPriests.id });

  console.log("Seed completed (admin@spbp.local).");
  await getPool().end();
}

if (require.main === module) {
  seed().catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  });
}
