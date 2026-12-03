import type { Source } from "../types";

/**
 * Primary sources the materials cite, opened and checked on the date given (editorial review AC-2). A material lists the
 * ones it uses; claims point to them by id. Regulators, central banks, statistical agencies and peer-reviewed papers only.
 */
const CHECKED = "2026-12-03";
const s = (id: string, title: string, publisher: string, url: string): Source => ({ id, title, publisher, url, checkedAt: CHECKED });

export const SOURCES = {
  bisFx2025: s("bisFx2025", "Global FX trading hits $9.6 trillion per day in April 2025 (Triennial Central Bank Survey, preliminary results)", "Bank for International Settlements",
    "https://www.bis.org/media-releases/20250930-global-fx-trading-hits-96-trillion-day-april-2025-and-otc-interest-rate-derivatives-surge-79"),
  secOrderTypes: s("secOrderTypes", "Types of Orders", "U.S. Securities and Exchange Commission, Investor.gov",
    "https://www.investor.gov/introduction-investing/investing-basics/how-stock-markets-work/types-orders"),
  secStopOrders: s("secStopOrders", "Investor Bulletin: Stop, Stop-Limit, and Trailing Stop Orders", "U.S. Securities and Exchange Commission, Investor.gov",
    "https://www.investor.gov/additional-resources/news-alerts/alerts-bulletins/investor-bulletin-stop-stop-limit-trailing-stop"),
  secBidAsk: s("secBidAsk", "Bid-ask spread (glossary)", "U.S. Securities and Exchange Commission, Investor.gov",
    "https://www.investor.gov/introduction-investing/investing-basics/glossary/bid-ask-spread"),
  beaGdp: s("beaGdp", "Gross domestic product (GDP) — glossary", "U.S. Bureau of Economic Analysis",
    "https://www.bea.gov/help/glossary/gross-domestic-product-gdp"),
  beaGdpEstimates: s("beaGdpEstimates", "GDP release: additional information (advance, second and third estimates)", "U.S. Bureau of Economic Analysis",
    "https://www.bea.gov/news/gdp-release-additional-information"),
  blsCpi: s("blsCpi", "Consumer Price Index", "U.S. Bureau of Labor Statistics", "https://www.bls.gov/cpi/"),
  blsEmpsit: s("blsEmpsit", "The Employment Situation: frequently asked questions", "U.S. Bureau of Labor Statistics", "https://www.bls.gov/news.release/empsit.faq.htm"),
  blsRevisions: s("blsRevisions", "Revisions to jobs numbers (Beyond the Numbers)", "U.S. Bureau of Labor Statistics",
    "https://www.bls.gov/opub/btn/volume-2/revisions-to-jobs-numbers.htm"),
  fedTarget: s("fedTarget", "Why does the Federal Reserve aim for inflation of 2 percent over the longer run?", "Board of Governors of the Federal Reserve System",
    "https://www.federalreserve.gov/faqs/economy_14400.htm"),
  fedGoals: s("fedGoals", "What economic goals does the Federal Reserve seek to achieve through its monetary policy?", "Board of Governors of the Federal Reserve System",
    "https://www.federalreserve.gov/faqs/what-economic-goals-does-federal-reserve-seek-to-achieve-through-monetary-policy.htm"),
  fedFomc: s("fedFomc", "About the FOMC", "Board of Governors of the Federal Reserve System", "https://www.federalreserve.gov/monetarypolicy/fomc.htm"),
  ecbStrategy: s("ecbStrategy", "The ECB's monetary policy strategy", "European Central Bank", "https://www.ecb.europa.eu/mopo/strategy/html/index.en.html"),
  ecbRates: s("ecbRates", "Key ECB interest rates", "European Central Bank", "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/key_ecb_interest_rates/html/index.en.html"),
  kt1979: s("kt1979", "Kahneman, D., Tversky, A. (1979). Prospect Theory: An Analysis of Decision under Risk. Econometrica, 47(2), 263–291", "Econometric Society",
    "https://doi.org/10.2307/1914185"),
  tk1974: s("tk1974", "Tversky, A., Kahneman, D. (1974). Judgment under Uncertainty: Heuristics and Biases. Science, 185(4157), 1124–1131", "Science (AAAS)",
    "https://doi.org/10.1126/science.185.4157.1124"),
  nickerson1998: s("nickerson1998", "Nickerson, R. S. (1998). Confirmation Bias: A Ubiquitous Phenomenon in Many Guises. Review of General Psychology, 2(2), 175–220", "American Psychological Association",
    "https://doi.org/10.1037/1089-2680.2.2.175"),
  odean1998: s("odean1998", "Odean, T. (1998). Are Investors Reluctant to Realize Their Losses? Journal of Finance, 53(5), 1775–1798", "American Finance Association",
    "https://doi.org/10.1111/0022-1082.00072"),
  barberOdean2008: s("barberOdean2008", "Barber, B. M., Odean, T. (2008). All That Glitters: The Effect of Attention and News on the Buying Behavior of Individual and Institutional Investors. Review of Financial Studies, 21(2), 785–818",
    "Oxford University Press", "https://doi.org/10.1093/rfs/hhm079"),
  baronHershey1988: s("baronHershey1988", "Baron, J., Hershey, J. C. (1988). Outcome Bias in Decision Evaluation. Journal of Personality and Social Psychology, 54(4), 569–579", "American Psychological Association",
    "https://doi.org/10.1037/0022-3514.54.4.569"),
  gollwitzerSheeran2006: s("gollwitzerSheeran2006", "Gollwitzer, P. M., Sheeran, P. (2006). Implementation Intentions and Goal Achievement: A Meta-analysis of Effects and Processes. Advances in Experimental Social Psychology, 38, 69–119", "Elsevier",
    "https://doi.org/10.1016/S0065-2601(06)38002-1"),
} as const satisfies Record<string, Source>;

export type SourceId = keyof typeof SOURCES;
export const sources = (...ids: SourceId[]): Source[] => ids.map((id) => SOURCES[id]);
