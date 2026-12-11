import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '../src/data');
const OUTPUT_PATH = path.join(DATA_DIR, 'mahadbtSchemes.json');
const GRS_OUTPUT_PATH = path.join(DATA_DIR, 'mahadbtGrs.json');
const META_PATH = path.join(DATA_DIR, 'mahadbtSyncMeta.json');

export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export const MAHADBT2_PORTALS = [
  { path: '/en/college-student', defaultCategories: ['student'], isStudentOnly: true },
  { path: '/en/school-student', defaultCategories: ['student'], isStudentOnly: true },
  { path: '/en/farmer', defaultCategories: ['farmer'], isFarmerOnly: true },
  { path: '/en/pensioner', defaultCategories: ['senior_citizen'], isSeniorCitizenOnly: true },
  { path: '/en/divyang', defaultCategories: ['disability'], isDisabilityOnly: true },
  { path: '/en/others', defaultCategories: ['general'], isStudentOnly: false },
];

const MAHADBT_FARMER_BASE = 'https://mahadbt.maharashtra.gov.in';
const MAHADBT_FARMER_LOGIN = `${MAHADBT_FARMER_BASE}/Farmer/AgriLogin/AgriLogin`;
const MAHADBT_FARMER_LANG = `${MAHADBT_FARMER_BASE}/Farmer/Home/ChangeLanguage?lang=en`;

function cleanHtmlText(str) {
  if (!str) return '';
  return str
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<\/td>/gi, ' | ')
    .replace(/<\/th>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#160;/gi, ' ')
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

function toSlug(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
}

function extractSections(modalHtml) {
  const sections = {};
  const rowRegex =
    /<p class="fw-bold mb-3 text-secondary text-uppercase">\s*<strong>([\s\S]*?)<\/strong>\s*<\/p>\s*<div class="card[^"]*">\s*<div class="card-body">([\s\S]*?)<\/div>\s*<\/div>/gi;
  let match;
  while ((match = rowRegex.exec(modalHtml)) !== null) {
    const heading = cleanHtmlText(match[1]).toLowerCase();
    const content = cleanHtmlText(match[2]);
    if (heading && content) {
      sections[heading] = content;
    }
  }
  return sections;
}

function parseMaxIncome(text) {
  const lakhMatch = text.match(/(?:rs\.?|inr|₹)?\s*([\d.]+)\s*lakhs?/i);
  if (lakhMatch) {
    const num = parseFloat(lakhMatch[1]);
    if (!Number.isNaN(num) && num > 0 && num <= 25) {
      return Math.round(num * 100000);
    }
  }
  const numMatch = text.match(/income[^\d]{0,30}(?:rs\.?|inr|₹)?\s*([\d,]{5,})/i);
  if (numMatch) {
    const val = parseInt(numMatch[1].replace(/,/g, ''), 10);
    if (!Number.isNaN(val) && val >= 50000) return val;
  }
  return undefined;
}

function parseMaxBenefit(text) {
  const matches = [...text.matchAll(/(?:rs\.?|inr|₹)\s*([\d,]+)/gi)];
  let max = 0;
  for (const m of matches) {
    const val = parseInt(m[1].replace(/,/g, ''), 10);
    if (!Number.isNaN(val) && val > max && val < 10000000) {
      max = val;
    }
  }
  return max > 0 ? max : 50000;
}

function inferCastes(title, text) {
  const combined = `${title} ${text}`.toLowerCase();
  const castes = new Set();
  if (/\bsc\b|scheduled caste/.test(combined)) castes.add('SC');
  if (/\bst\b|scheduled tribe|tribal/.test(combined)) castes.add('ST');
  if (/\bobc\b|\bvjnt\b|\bsbc\b|\bsebc\b|other backward/.test(combined)) castes.add('OBC');
  if (/\bews\b|economically weaker/.test(combined)) castes.add('EWS');
  if (/minority|muslim|christian|sikh|buddhist|jain|parsi/.test(combined)) castes.add('Minority');
  return castes.size > 0 ? [...castes] : ['All'];
}

function inferCategories(portal, title, combinedText) {
  const cats = new Set(portal.defaultCategories);
  const lower = `${title} ${combinedText}`.toLowerCase();
  if (/\bstudent\b|scholarship|hostel|tuition|matric|education|fellowship/.test(lower)) cats.add('student');
  if (/\bwomen\b|\bgirls\b|\bfemale\b|widow|maternity|mahila/.test(lower)) cats.add('women');
  if (/disabled|disability|divyang|handicapped/.test(lower)) cats.add('disability');
  if (/farmer|agri|crop|krishi|kisan|irrigation/.test(lower)) cats.add('farmer');
  if (/senior|pension|old age|elderly/.test(lower)) cats.add('senior_citizen');
  if (/housing|awas|home|shelter/.test(lower)) cats.add('housing');
  if (/health|medical|hospital|insurance/.test(lower)) cats.add('healthcare');
  if (/skill|employment|training|entrepreneur|artisan|loan/.test(lower)) cats.add('unemployed');
  return [...cats];
}

function inferBenefitType(portal, combinedText) {
  const lower = combinedText.toLowerCase();
  if (portal.isStudentOnly || /scholarship|tuition|freeship|hostel|stipend/.test(lower)) {
    return 'Scholarship & Fee Waiver';
  }
  if (/pension|allowance|assistance|grant|dbt/.test(lower)) return 'Direct Cash Transfer';
  if (/housing|awas/.test(lower)) return 'Housing / Infrastructure';
  if (/health|medical/.test(lower)) return 'Health & Insurance';
  if (/skill|training/.test(lower)) return 'Skill Training & Certification';
  if (/loan|subsidy/.test(lower)) return 'Subsidized Loan / Capital';
  return 'Direct Cash Transfer';
}

function parseDocuments(docsText) {
  if (!docsText) {
    return [
      { name: 'Aadhaar Card', description: 'Mandatory for MahaDBT2 authentication', mandatory: true },
      { name: 'Maharashtra Domicile Certificate', description: 'Proof of Maharashtra residence', mandatory: true },
      { name: 'Income Certificate', description: 'Issued by Tahsildar / Competent Authority', mandatory: true },
    ];
  }

  const lines = docsText
    .split(/\n+/)
    .map(l => l.replace(/^[\d.)\-•*\s]+/, '').trim())
    .filter(l => l.length > 3 && l.length < 180);

  if (lines.length === 0) {
    return [
      { name: 'Aadhaar Card & Bank Passbook', description: 'Seeded with NPCI for DBT', mandatory: true },
      { name: 'Domicile & Income Certificate', description: 'Issued by competent Maharashtra authority', mandatory: true },
    ];
  }

  return lines.slice(0, 10).map(name => ({
    name,
    description: 'Required as per MahaDBT2 scheme guidelines',
    mandatory: !/if applicable|optional/i.test(name),
  }));
}

async function fetchPortalSchemes(portal) {
  const portalUrl = `https://mahadbt2.maharashtra.gov.in${portal.path}`;
  const res = await fetch(portalUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${portalUrl}`);
  }

  const html = await res.text();
  const rowRegex = /<tr\s+data-index="(\d+)">([\s\S]*?)<\/tr>/gi;
  const parsed = [];
  let rowMatch;

  while ((rowMatch = rowRegex.exec(html)) !== null) {
    const idx = rowMatch[1];
    const rowHtml = rowMatch[2];
    const tds = [...rowHtml.matchAll(/<td>([\s\S]*?)<\/td>/gi)].map(m => cleanHtmlText(m[1]));
    const department = tds[0] || 'Government of Maharashtra';
    const howToApplyNote = tds[1] || 'Apply through MahaDBT2 portal using registered MahaID.';
    const title = tds[2] || `MahaDBT2 Scheme ${idx}`;

    const detailsRegex = new RegExp(
      `id="details-modal-${idx}"([\\s\\S]*?)(?=<!--\\s*GRs Modal|id="grs-modal-${idx}")`,
      'i'
    );
    const detailsHtml = html.match(detailsRegex)?.[1] || '';
    const detailsSections = extractSections(detailsHtml);

    const benefitRegex = new RegExp(
      `id="benefit-modal-${idx}"([\\s\\S]*?)(?=<!--\\s*Details Modal|id="details-modal-${Number(idx) + 1}"|<\\/div>\\s*<\\/div>\\s*<script)`,
      'i'
    );
    const benefitHtml = html.match(benefitRegex)?.[1] || '';
    const benefitSections = extractSections(benefitHtml);

    const description = detailsSections['description'] || '';
    const benefits =
      detailsSections['benefits'] ||
      benefitSections['tentative benefits'] ||
      benefitSections['tentative beneftits'] ||
      'Financial Assistance / DBT Benefit';
    const eligibility = detailsSections['eligibility'] || '';
    const docsText = detailsSections['documents required'] || '';
    const timeline = detailsSections['application timeline'] || 'Active for Academic Year (MahaDBT2)';
    const renewal = detailsSections['renewal policy'] || '';

    const combinedText = `${title} ${description} ${benefits} ${eligibility}`;
    const isGirlsOnly =
      /\bgirls\b|\bfemale\b|\bmuli\b|\bwomen\b/i.test(title) &&
      !/male\s*\/\s*female|boys/i.test(combinedText);
    const isDisabilityOnly =
      Boolean(portal.isDisabilityOnly) || /disabled|disability|handicapped|divyang/i.test(title);

    const maxIncome = parseMaxIncome(`${title} ${eligibility} ${benefits}`);
    const maxBenefit = parseMaxBenefit(`${benefits} ${description}`);
    const castes = inferCastes(title, eligibility);
    const categories = inferCategories(portal, title, combinedText);
    const benefitType = inferBenefitType(portal, combinedText);

    const shortDescSource = description || eligibility || benefits;
    const shortDescription =
      shortDescSource.length > 210 ? `${shortDescSource.slice(0, 207).trim()}...` : shortDescSource;

    const detailedParts = [
      description,
      benefits ? `Benefits: ${benefits}` : '',
      eligibility ? `Eligibility: ${eligibility}` : '',
      renewal ? `Renewal Policy: ${renewal}` : '',
    ].filter(Boolean);

    const portalTag = portal.path.replace('/en/', '');
    const slug = toSlug(`${portalTag}-${title}`) || `mahadbt2-${portalTag}-${idx}`;

    // Extract GR Documents (grs-modal-<idx>)
    const grsRegex = new RegExp(
      `id="grs-modal-${idx}"([\\s\\S]*?)(?=<!--\\s*Tentative Benefit Modal|id="benefit-modal-${idx}")`,
      'i'
    );
    const grsHtml = html.match(grsRegex)?.[1] || '';
    const grRowRegex = /<tr>\s*<td>[\s\S]*?<\/td>\s*<td>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>\s*<\/tr>/gi;
    const grDocuments = [];
    let grMatch;
    while ((grMatch = grRowRegex.exec(grsHtml)) !== null) {
      const fileName = cleanHtmlText(grMatch[1]);
      const dateStr = cleanHtmlText(grMatch[2]);
      const href = grMatch[3].match(/href=["']([^"']+)["']/i)?.[1] || '';
      if (fileName && href) {
        const pdfUrl = href.startsWith('http') ? href : `https://mahadbt2.maharashtra.gov.in${href}`;
        grDocuments.push({
          id: `gr-${portalTag}-${idx}-${grDocuments.length}`,
          schemeTitle: title,
          department: `${department}, Government of Maharashtra`,
          portal: portalTag,
          title: fileName,
          date: dateStr || 'Official GR',
          pdfUrl,
        });
      }
    }

    parsed.push({
      id: `mahadbt2-${portalTag}-${idx}-${toSlug(title).slice(0, 32)}`,
      slug,
      title,
      ministryOrOrganization: `${department}, Government of Maharashtra`,
      type: 'State Government',
      category: categories,
      benefitType,
      shortDescription: shortDescription || `${department} scheme on MahaDBT2.`,
      detailedDescription: detailedParts.join('\n\n') || title,
      financialBenefitMax: maxBenefit,
      financialBenefitText: benefits.split('\n')[0].slice(0, 140) || 'DBT Benefit / Financial Assistance',
      deadline: timeline,
      isPopular: Number(idx) < 8 && portalTag === 'college-student',
      isNew: true,
      tags: ['MahaDBT2', 'Maharashtra', portalTag, department, ...castes.filter(c => c !== 'All')],
      eligibilityCriteria: {
        allowedStates: ['Maharashtra'],
        ...(portal.isStudentOnly ? { isStudentOnly: true } : {}),
        ...(portal.isFarmerOnly ? { isFarmerOnly: true } : {}),
        ...(portal.isSeniorCitizenOnly ? { isSeniorCitizenOnly: true } : {}),
        genders: isGirlsOnly ? ['Female'] : ['All'],
        castes,
        ...(maxIncome ? { maxAnnualIncome: maxIncome } : {}),
        ...(isDisabilityOnly ? { isDisabilityOnly: true, minDisabilityPercentage: 40 } : {}),
        customRules: eligibility ? [eligibility.slice(0, 300)] : undefined,
      },
      requiredDocuments: parseDocuments(docsText),
      applicationSteps: [
        'Register or sign in with your MahaID on the official MahaDBT2 portal (mahadbt2.maharashtra.gov.in).',
        howToApplyNote,
        'Fill in profile, domicile, caste, and income details and upload required certificates.',
        'Submit the application and track approval and DBT disbursement status online.',
      ],
      officialPortalUrl: portalUrl,
      _grDocuments: grDocuments,
    });
  }

  return parsed;
}

function extractFarmerSection(html, heading) {
  const regex = new RegExp(
    `<h3>\\s*${heading}\\s*<\\/h3>\\s*(?:<p>([\\s\\S]*?)<\\/p>|<ul[^>]*>([\\s\\S]*?)<\\/ul>)`,
    'i'
  );
  const match = html.match(regex);
  if (!match) return '';
  return cleanHtmlText(match[1] || match[2] || '');
}

async function fetchMahadbtFarmerSchemes() {
  const rLang = await fetch(MAHADBT_FARMER_LANG, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
  });
  const cookies = rLang.headers.getSetCookie
    ? rLang.headers.getSetCookie()
    : [rLang.headers.get('set-cookie')].filter(Boolean);
  const cookieHeader = cookies.map(c => c.split(';')[0]).join('; ');

  const res = await fetch(MAHADBT_FARMER_LOGIN, {
    headers: { 'User-Agent': 'Mozilla/5.0', ...(cookieHeader ? { Cookie: cookieHeader } : {}) },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching MahaDBT Farmer portal`);
  }

  const html = await res.text();
  const linkRegex = /<a[^>]*href=["']([^"']*\/Farmer\/SchemeData\/SchemeData\?str=[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const links = [];
  const seenUrls = new Set();
  let m;
  while ((m = linkRegex.exec(html)) !== null) {
    const fullUrl = m[1].startsWith('http') ? m[1] : `${MAHADBT_FARMER_BASE}${m[1]}`;
    const title = cleanHtmlText(m[2]);
    if (title && !seenUrls.has(fullUrl)) {
      seenUrls.add(fullUrl);
      links.push({ url: fullUrl, title });
    }
  }

  const detailResults = await Promise.allSettled(
    links.map(async (item, idx) => {
      const dRes = await fetch(item.url, {
        headers: { 'User-Agent': 'Mozilla/5.0', ...(cookieHeader ? { Cookie: cookieHeader } : {}) },
        signal: AbortSignal.timeout(15000),
      });
      if (!dRes.ok) {
        throw new Error(`HTTP ${dRes.status} for ${item.title}`);
      }
      const dHtml = await dRes.text();
      const department = extractFarmerSection(dHtml, 'Department Name') || 'Agriculture Department';
      const overview = extractFarmerSection(dHtml, 'Overview');
      const benefit = extractFarmerSection(dHtml, 'Benefit') || 'Agriculture Subsidy / DBT Assistance';
      const eligibility = extractFarmerSection(dHtml, 'Eligibility');
      const docsText = extractFarmerSection(dHtml, 'Required Documents');

      const combined = `${item.title} ${overview} ${benefit} ${eligibility}`;
      const castes = inferCastes(item.title, eligibility);
      const maxIncome = parseMaxIncome(combined);
      const maxBenefit = parseMaxBenefit(`${benefit} ${overview}`);
      const shortSrc = overview || eligibility || benefit;
      const shortDescription = shortSrc.length > 210 ? `${shortSrc.slice(0, 207).trim()}...` : shortSrc;

      return {
        id: `mahadbt-farmer-${idx}-${toSlug(item.title).slice(0, 36)}`,
        slug: toSlug(`farmer-${item.title}`),
        title: item.title,
        ministryOrOrganization: `${department}, Government of Maharashtra`,
        type: 'State Government',
        category: ['farmer'],
        benefitType: /tractor|mechanization|equipment|pump|irrigation/i.test(combined)
          ? 'Equipment / Seeds / Raw Material'
          : 'Subsidized Loan / Capital',
        shortDescription: shortDescription || `${department} scheme for Maharashtra farmers.`,
        detailedDescription: [
          overview,
          benefit ? `Benefits: ${benefit}` : '',
          eligibility ? `Eligibility: ${eligibility}` : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
        financialBenefitMax: maxBenefit,
        financialBenefitText: benefit.split('\n')[0].slice(0, 140) || 'Agriculture Subsidy (DBT)',
        deadline: 'Active on MahaDBT Farmer Portal',
        isPopular: idx < 5,
        isNew: true,
        tags: ['MahaDBT', 'Maharashtra', 'Farmer', 'Agriculture', department, ...castes.filter(c => c !== 'All')],
        eligibilityCriteria: {
          allowedStates: ['Maharashtra'],
          isFarmerOnly: true,
          genders: ['All'],
          castes,
          ...(maxIncome ? { maxAnnualIncome: maxIncome } : {}),
          customRules: eligibility ? [eligibility.slice(0, 300)] : undefined,
        },
        requiredDocuments: parseDocuments(docsText),
        applicationSteps: [
          'Register or log in on MahaDBT Farmer Portal (mahadbt.maharashtra.gov.in/Farmer/AgriLogin/AgriLogin) using Aadhaar / Farmer ID.',
          'Complete farmer profile with 7/12 extract, 8-A certificate, and bank account details.',
          'Select the agriculture scheme component and submit your application for lottery/pre-sanction.',
          'Upload invoice/documents after pre-sanction to receive DBT subsidy in your bank account.',
        ],
        officialPortalUrl: item.url,
      };
    })
  );

  return detailResults
    .filter(r => r.status === 'fulfilled')
    .map(r => r.value);
}

export function getMahadbtSyncMeta() {
  try {
    if (fs.existsSync(META_PATH)) {
      return JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
    }
  } catch {
    // ignore corrupt meta
  }
  return { lastSyncedAt: null, totalCount: 0, portalCounts: {} };
}

export function getStoredMahadbtSchemes() {
  try {
    if (fs.existsSync(OUTPUT_PATH)) {
      return JSON.parse(fs.readFileSync(OUTPUT_PATH, 'utf8'));
    }
  } catch {
    // ignore
  }
  return [];
}

export function getStoredMahadbtGrs() {
  try {
    if (fs.existsSync(GRS_OUTPUT_PATH)) {
      return JSON.parse(fs.readFileSync(GRS_OUTPUT_PATH, 'utf8'));
    }
  } catch {
    // ignore
  }
  return [];
}

/**
 * Fetch all MahaDBT2 portals, replace stale/removed schemes, and persist updated JSON + sync timestamp.
 */
export async function syncAllMahadbt2Schemes() {
  const [portalResults, farmerResult] = await Promise.all([
    Promise.allSettled(MAHADBT2_PORTALS.map(p => fetchPortalSchemes(p))),
    fetchMahadbtFarmerSchemes().catch(err => {
      console.warn('[MahaDBT Farmer Sync] Note:', err?.message || err);
      return [];
    }),
  ]);

  const allSchemes = [];
  const allGrs = [];
  const seenKeys = new Set();
  const seenGrUrls = new Set();
  const portalCounts = {};

  portalResults.forEach((res, i) => {
    const portal = MAHADBT2_PORTALS[i];
    if (res.status === 'fulfilled') {
      portalCounts[portal.path] = res.value.length;
      for (const rawScheme of res.value) {
        const { _grDocuments, ...scheme } = rawScheme;
        if (Array.isArray(_grDocuments)) {
          for (const gr of _grDocuments) {
            if (!seenGrUrls.has(gr.pdfUrl)) {
              seenGrUrls.add(gr.pdfUrl);
              allGrs.push(gr);
            }
          }
        }
        const dedupKey = `${scheme.title.toLowerCase().trim()}::${scheme.ministryOrOrganization.toLowerCase().trim()}`;
        if (!seenKeys.has(dedupKey)) {
          seenKeys.add(dedupKey);
          allSchemes.push(scheme);
        }
      }
    } else {
      portalCounts[portal.path] = -1;
      console.warn(`[MahaDBT2 Sync] Failed ${portal.path}:`, res.reason?.message || res.reason);
    }
  });

  portalCounts['/Farmer/AgriLogin'] = farmerResult.length;
  for (const scheme of farmerResult) {
    const dedupKey = `${scheme.title.toLowerCase().trim()}::${scheme.ministryOrOrganization.toLowerCase().trim()}`;
    if (!seenKeys.has(dedupKey)) {
      seenKeys.add(dedupKey);
      allSchemes.push(scheme);
    }
  }

  if (allSchemes.length === 0) {
    throw new Error('MahaDBT2 sync returned 0 schemes; keeping existing dataset intact.');
  }

  // Sort GRs newest date first
  allGrs.sort((a, b) => {
    const da = Date.parse(a.date) || 0;
    const db = Date.parse(b.date) || 0;
    return db - da;
  });

  const meta = {
    lastSyncedAt: new Date().toISOString(),
    nextSyncAfter: new Date(Date.now() + SEVEN_DAYS_MS).toISOString(),
    totalCount: allSchemes.length,
    totalGrCount: allGrs.length,
    portalCounts,
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(allSchemes, null, 2), 'utf8');
  fs.writeFileSync(GRS_OUTPUT_PATH, JSON.stringify(allGrs, null, 2), 'utf8');
  fs.writeFileSync(META_PATH, JSON.stringify(meta, null, 2), 'utf8');

  return { schemes: allSchemes, grs: allGrs, meta };
}

export function isSyncDue() {
  const meta = getMahadbtSyncMeta();
  if (!meta.lastSyncedAt) return true;
  const elapsed = Date.now() - new Date(meta.lastSyncedAt).getTime();
  return Number.isNaN(elapsed) || elapsed >= SEVEN_DAYS_MS;
}
