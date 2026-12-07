/**
 * TASE security number -> TradingView symbol, for funds whose prices Bizportal/Google can't serve from a
 * data-centre IP. Matched by ISIN/name and checked against real prices; add a line to cover another fund.
 */
export const TASE_TRADINGVIEW_SYMBOLS: Readonly<Record<string, string>> = {
  '1185164': 'TASE:IN.FF7', // Invesco MSCI World UCITS ETF (IE00B60SX394)
  '1183490': 'TASE:IN.FF6', // Invesco MSCI Emerging Markets UCITS ETF (IE00B3DWVS88)
  '1159250': 'TASE:IS.FF702', // iShares Core S&P 500 UCITS ETF (IE00B5BMR087)
  '1159094': 'TASE:IS.FF301', // iShares Core MSCI Europe UCITS ETF EUR Acc (IE00B4K48X80)
  '1159169': 'TASE:IS.FF101', // iShares Core MSCI EM IMI UCITS ETF (IE00BKM4GZ66) - matched by price/name
}
