export const PRICE_SOURCES = ['manual', 'tradingview', 'bizportal', 'google', 'yahoo', 'last_known'] as const
export type PriceSource = (typeof PRICE_SOURCES)[number]

/** A unit price in ILS, or `price: null` when no source could provide one. */
export interface PriceQuote {
  price: number | null
  name: string | null
  source: PriceSource | null
}

export const NO_QUOTE: PriceQuote = { price: null, name: null, source: null }
