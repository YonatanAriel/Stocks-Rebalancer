import { z } from 'zod'

/** Tickers end up in outbound URLs, so only a narrow, safe alphabet is accepted. */
export const tickerSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9.-]{0,14}$/, 'Ticker may contain letters, digits, "." and "-" (max 15 characters)')
  .describe('Ticker symbol (e.g. NVDA) or Israeli security number (e.g. 1185164)')

export const portfolioNameSchema = z
  .string()
  .min(1)
  .max(80)
  .optional()
  .describe('Portfolio name. Defaults to the first portfolio.')

export const MAX_TICKERS = 15
