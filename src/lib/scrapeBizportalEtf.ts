import * as cheerio from "cheerio";
import { fetchHtml } from "./scrapers/fetch-html";

export type BizportalEtfSnapshot = {
  securityId: string;
  sourceUrl: string;
  name: string | null;
  asOf: string | null;
  unitValueText: string | null;
  changeText: string | null;
  turnoverText: string | null;
  monthReturnText: string | null;
  yearReturnText: string | null;
  threeMonthReturnText: string | null;
  twelveMonthReturnText: string | null;
  standardDeviationText: string | null;
  sharpeRatioText: string | null;
  rawPairs: Record<string, string>;
};

function clean(text?: string | null) {
  return text?.replace(/\s+/g, " ").trim() || null;
}

function pickValueNearLabel($: cheerio.CheerioAPI, label: string) {
  const nodes = $(`*:contains("${label}")`).toArray();

  for (const node of nodes) {
    const el = $(node);
    const text = clean(el.text());
    if (text === label) {
      const parentText = clean(el.parent().text());
      if (parentText && parentText !== label) {
        const candidate = parentText.replace(label, "").trim();
        if (candidate) return candidate;
      }

      const nextText = clean(el.next().text());
      if (nextText) return nextText;

      const parent = el.parent();
      const kids = parent
        .children()
        .toArray()
        .map((x) => clean($(x).text()))
        .filter(Boolean) as string[];
      const idx = kids.indexOf(label);
      if (idx >= 0 && kids[idx + 1]) return kids[idx + 1];
    } else if (text?.startsWith(label)) {
      return clean(text.replace(label, "").replace(/^[:：]/, ""));
    }
  }

  return null;
}

function extractPriceFromRawPairs(rawPairs: Record<string, string>): string | null {
  for (const key of Object.keys(rawPairs)) {
    const match = key.match(/(\d{1,3}(?:,\d{3})*(?:\.\d+)?)[+-]?\d*\.?\d*%/);
    if (match) {
      return match[1];
    }
  }
  
  for (const [key, value] of Object.entries(rawPairs)) {
    if (key.includes("שווי") || key.includes("מחיר")) {
      const match = value.match(/(\d{1,3}(?:,\d{3})*\.?\d+)/);
      if (match) {
        return match[1];
      }
    }
  }
  
  return null;
}

function collectLabelValuePairs($: cheerio.CheerioAPI) {
  const result: Record<string, string> = {};

  $("li, div, span, td").each((_, node) => {
    const text = clean($(node).text());
    if (!text) return;

    const match = text.match(/^([^:]{1,80}):\s*(.+)$/);
    if (!match) return;

    const key = clean(match[1]);
    const value = clean(match[2]);

    if (key && value && !result[key]) {
      result[key] = value;
    }
  });

  return result;
}

function parseSnapshot(
  securityId: string,
  sourceUrl: string,
  html: string
): BizportalEtfSnapshot {
  const $ = cheerio.load(html);

  const rawPairs = collectLabelValuePairs($);

  const name =
    clean($("h1").first().text()) ||
    clean($("title").text()?.split(" - ")[0]) ||
    null;

  const asOf =
    pickValueNearLabel($, "נכון ל") || rawPairs["נכון ל"] || null;

  const topRateText = clean($(".top-rate-line .num").first().text());
  const paperRateText = clean($(".paper_top_title #paper_rate .num").first().text());

  const unitValueText =
    (topRateText && topRateText !== "--" ? topRateText : null) ||
    (paperRateText && paperRateText !== "--" ? paperRateText : null) ||
    (pickValueNearLabel($, "שווי יחידה") !== "--" ? pickValueNearLabel($, "שווי יחידה") : null) ||
    (rawPairs["שווי יחידה"] !== "--" ? rawPairs["שווי יחידה"] : null) ||
    (pickValueNearLabel($, "מחיר פדיון") !== "--" ? pickValueNearLabel($, "מחיר פדיון") : null) ||
    (rawPairs["מחיר פדיון"] !== "--" ? rawPairs["מחיר פדיון"] : null) ||
    extractPriceFromRawPairs(rawPairs) ||
    null;

  const changeText = pickValueNearLabel($, "שינוי") || null;
  const turnoverText =
    pickValueNearLabel($, "תמורה") || rawPairs["תמורה"] || null;
  const monthReturnText =
    pickValueNearLabel($, "% החודש") || rawPairs["% החודש"] || null;
  const yearReturnText =
    pickValueNearLabel($, "% השנה") || rawPairs["% השנה"] || null;
  const threeMonthReturnText =
    pickValueNearLabel($, "% 3 חודשים") ||
    rawPairs["% 3 חודשים"] ||
    null;
  const twelveMonthReturnText =
    pickValueNearLabel($, "% 12 חודשים") ||
    rawPairs["% 12 חודשים"] ||
    null;
  
  const standardDeviationText =
    pickValueNearLabel($, "סטיית תקן") || 
    rawPairs["סטיית תקן"] || 
    null;
  
  const sharpeRatioText =
    pickValueNearLabel($, "שארפ (שנה)") || 
    rawPairs["שארפ (שנה)"] ||
    pickValueNearLabel($, "שארפ") || 
    rawPairs["שארפ"] ||
    null;

  return {
    securityId,
    sourceUrl,
    name,
    asOf,
    unitValueText,
    changeText,
    turnoverText,
    monthReturnText,
    yearReturnText,
    threeMonthReturnText,
    twelveMonthReturnText,
    standardDeviationText,
    sharpeRatioText,
    rawPairs,
  };
}

export async function scrapeBizportalEtf(
  securityId: string
): Promise<BizportalEtfSnapshot> {
  if (!/^\d{6,8}$/.test(securityId)) throw new Error("Invalid security id");

  // A traded-fund page exists for ETFs, a mutual-fund page for everything else (e.g. money-market funds).
  // A page that loads but shows no price falls through to the next kind.
  let fallback: BizportalEtfSnapshot | null = null;
  // Mutual funds have 7-digit numbers starting with 5; trying the likelier page first saves scraper credits.
  const kinds = securityId.startsWith("5") ? ["mutualfunds", "tradedfund"] : ["tradedfund", "mutualfunds"];
  for (const kind of kinds) {
    const sourceUrl = `https://www.bizportal.co.il/${kind}/quote/profile/${securityId}`;
    const html = await fetchHtml(sourceUrl);
    if (!html) continue;
    const snapshot = parseSnapshot(securityId, sourceUrl, html);
    if (snapshot.unitValueText) return snapshot;
    fallback ??= snapshot;
  }
  if (!fallback) throw new Error("Bizportal page could not be fetched");
  return fallback;
}
