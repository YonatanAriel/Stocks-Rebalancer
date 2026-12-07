import type { McpServer } from '@modelcontextprotocol/server'
import { registerGetNetWorth } from './get-net-worth'
import { registerGetPortfolio } from './get-portfolio'
import { registerGetPrices } from './get-prices'
import { registerGetRebalance } from './get-rebalance'
import { registerSimulateDeposit } from './simulate-deposit'

/** Every tool is read-only; none of them can modify data. */
export function registerTools(server: McpServer) {
  registerGetPortfolio(server)
  registerGetPrices(server)
  registerGetRebalance(server)
  registerSimulateDeposit(server)
  registerGetNetWorth(server)
}
