import { NextRequest, NextResponse } from "next/server";
import { getAssetPrice } from "@/actions/finance";
import { scrapeBizportalEtf } from "@/lib/scrapeBizportalEtf";
import YahooFinance from 'yahoo-finance2';
import { requireUser } from "@/lib/require-user";
import { isValidTicker } from "@/lib/validation";

const yf = new YahooFinance();

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ ticker: string }> }
) {
  const { ticker } = await params;

  // Public by default (middleware skips /api) and each call triggers outbound scraping: lock it down.
  if (!isValidTicker(ticker)) return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  try {
    await requireUser({ name: "details", max: 60 });
  } catch (error) {
    const limited = error instanceof Error && error.message.startsWith("Rate limit");
    return NextResponse.json({ error: limited ? "Too many requests" : "Unauthorized" }, { status: limited ? 429 : 401 });
  }
  
  try {
    // Get basic price data
    const { price, name } = await getAssetPrice(ticker);
    
    if (!price) {
      return NextResponse.json(
        { error: "Price not found" },
        { status: 404 }
      );
    }
    
    // Check if it's an Israeli security (numeric ticker)
    const isIsraeliSecurity = /^\d{6,8}$/.test(ticker);
    
    let detailData: any = {
      ticker,
      name: name || ticker,
      price,
    };
    
    // If Israeli security, try to get additional data from Bizportal
    if (isIsraeliSecurity) {
      try {
        const bizData = await scrapeBizportalEtf(ticker);
        
        if (bizData.monthReturnText || bizData.threeMonthReturnText || bizData.yearReturnText || bizData.twelveMonthReturnText || bizData.standardDeviationText || bizData.sharpeRatioText) {
          // Extract only the first percentage value from the text (in case it contains multiple values)
          const extractPercentage = (value: string | null | undefined) => {
            if (!value) return value;
            // Match the first number with optional minus/plus and percentage sign
            const match = value.match(/([-+]?\d+\.?\d*)%/);
            return match ? `${match[1]}%` : value;
          };
          
          // Clean non-percentage values (remove Hebrew, parentheses, colons)
          const cleanValue = (value: string | null | undefined) => {
            if (!value) return value;
            return value
              .replace(/[\u0590-\u05FF]/g, '') // Remove all Hebrew characters
              .replace(/[():]/g, '') // Remove parentheses and colons
              .replace(/\s+/g, ' ') // Normalize whitespace
              .trim();
          };
          
          detailData.performance = {
            oneMonth: extractPercentage(bizData.monthReturnText),
            threeMonth: extractPercentage(bizData.threeMonthReturnText),
            ytd: extractPercentage(bizData.yearReturnText),
            oneYear: extractPercentage(bizData.twelveMonthReturnText),
            standardDeviation: cleanValue(bizData.standardDeviationText),
            sharpeRatio: cleanValue(bizData.sharpeRatioText),
          };
        }
        
        // Add change data if available
        if (bizData.changeText) {
          const changeMatch = bizData.changeText.match(/([-+]?[\d.]+)%?/);
          if (changeMatch) {
            detailData.changePercent = parseFloat(changeMatch[1]);
          }
        }
        
        // Add last updated date
        if (bizData.asOf) {
          detailData.lastUpdated = bizData.asOf;
        }
        
        if (bizData.turnoverText) {
          const volumeMatch = bizData.turnoverText.match(/^([\d,]+)/);
          detailData.overview = {
            ...detailData.overview,
            volume: volumeMatch ? volumeMatch[1] : bizData.turnoverText,
          };
        }
      } catch (error) {
      }
    } else {
      try {
        const quote = await yf.quote(ticker);
        
        const usdIlsRate = await yf.quote('ILS=X').then(q => q.regularMarketPrice || 3.7).catch(() => 3.7);
        
        if (quote.regularMarketChangePercent !== undefined) {
          detailData.changePercent = quote.regularMarketChangePercent;
        }
        
        detailData.overview = {
          marketCap: quote.marketCap ? `$${(quote.marketCap / 1e9).toFixed(2)}B` : undefined,
          volume: quote.regularMarketVolume ? quote.regularMarketVolume.toLocaleString() : undefined,
          avgVolume: quote.averageDailyVolume3Month ? quote.averageDailyVolume3Month.toLocaleString() : undefined,
          high52Week: quote.fiftyTwoWeekHigh ? quote.fiftyTwoWeekHigh * usdIlsRate : undefined,
          low52Week: quote.fiftyTwoWeekLow ? quote.fiftyTwoWeekLow * usdIlsRate : undefined,
          beta: quote.beta,
          peRatio: quote.trailingPE,
          dividendYield: quote.dividendYield ? `${quote.dividendYield.toFixed(2)}%` : undefined,
        };
        
        try {
          const now = new Date();
          const oneYearAgo = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());
          const ytdStart = new Date(now.getFullYear(), 0, 1);
          const oneMonthAgo = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
          const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 3, now.getDate());
          
          const historical = await yf.historical(ticker, {
            period1: oneYearAgo,
            period2: now,
            interval: '1d'
          });
          
          if (historical && historical.length > 0) {
            const currentPrice = quote.regularMarketPrice || price;
            
            const ytdPrice = historical.find(d => new Date(d.date) >= ytdStart)?.close;
            const oneMonthPrice = historical.find(d => new Date(d.date) >= oneMonthAgo)?.close;
            const threeMonthPrice = historical.find(d => new Date(d.date) >= threeMonthsAgo)?.close;
            const oneYearPrice = historical[0]?.close;
            
            detailData.performance = {
              oneMonth: oneMonthPrice ? `${(((currentPrice - oneMonthPrice) / oneMonthPrice) * 100).toFixed(2)}%` : undefined,
              threeMonth: threeMonthPrice ? `${(((currentPrice - threeMonthPrice) / threeMonthPrice) * 100).toFixed(2)}%` : undefined,
              ytd: ytdPrice ? `${(((currentPrice - ytdPrice) / ytdPrice) * 100).toFixed(2)}%` : undefined,
              oneYear: oneYearPrice ? `${(((currentPrice - oneYearPrice) / oneYearPrice) * 100).toFixed(2)}%` : undefined,
            };
          }
        } catch (histError) {
        }
      } catch (error) {
      }
    }
    
    return NextResponse.json(detailData, {
      headers: {
        'Cache-Control': 'private, max-age=300',
      }
    });
  } catch (error) {
    console.error("stock-details failed", error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: "Could not load details" },
      { status: 500 }
    );
  }
}
