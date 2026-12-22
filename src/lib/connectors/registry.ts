import { bossConnector } from './boss'
import { browserAssistedConnector } from './browser-assisted'
import { commercialScraperConnector } from './commercial-scraper'
import { manualConnector } from './manual'
import { publicApiConnector } from './public-api'
import type { SourceConnector } from './types'

export const connectors: SourceConnector[] = [
  manualConnector,
  browserAssistedConnector,
  bossConnector,
  publicApiConnector,
  commercialScraperConnector
]

export function getConnector(id: string) {
  return connectors.find((connector) => connector.id === id)
}
