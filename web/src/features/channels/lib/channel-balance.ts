/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import i18next from 'i18next'

import {
  formatCurrencyFromUSD,
  getCurrencyFractionDigits,
  type CurrencyFormatOptions,
} from '@/lib/currency'
import { formatNumber } from '@/lib/format'

import type {
  Channel,
  ChannelBalanceResult,
  ChannelBalanceWindow,
} from '../types'

/**
 * A balance amount in the currency the upstream reports it in. A USD amount
 * follows the site's display currency, as the balance column always has; any
 * other currency is shown as reported, and a unit that is no ISO currency
 * code (credits, points) follows the number.
 */
export function formatChannelBalanceAmount(
  amount: number,
  currency: string | null | undefined,
  options: CurrencyFormatOptions = {}
): string {
  const code = currency?.trim() || 'USD'
  if (code.toUpperCase() === 'USD') {
    return formatCurrencyFromUSD(amount, options)
  }
  try {
    return new Intl.NumberFormat(options.locale, {
      style: 'currency',
      currency: code,
      notation: options.compact ? 'compact' : 'standard',
      minimumFractionDigits: 0,
      maximumFractionDigits: options.compact
        ? 1
        : getCurrencyFractionDigits(amount, options),
    }).format(amount)
  } catch {
    return `${formatNumber(amount, options.locale)} ${code}`
  }
}

/** How full the fullest window is, in percent; null without a limit. */
export function getChannelBalanceUsedPercent(
  windows: ChannelBalanceWindow[] | null | undefined
): number | null {
  let percent: number | null = null
  for (const window of windows ?? []) {
    if (!(window.limit > 0)) continue
    const used = Math.round((window.used / window.limit) * 100)
    percent = Math.max(percent ?? 0, used)
  }
  return percent
}

/**
 * The short form of a balance: unlimited, the amount in its own currency, or
 * how full its fullest window is. Without a result it is the USD balance.
 */
export function formatChannelBalanceSummary(
  result: ChannelBalanceResult | null | undefined,
  usdBalance: number,
  options: CurrencyFormatOptions = {}
): string {
  if (result?.unlimited) return i18next.t('Unlimited')
  if (result?.amount != null) {
    return formatChannelBalanceAmount(result.amount, result.currency, options)
  }
  const percent = getChannelBalanceUsedPercent(result?.windows)
  if (result && percent !== null) {
    return i18next.t('{{percent}}% used', { percent })
  }
  return formatCurrencyFromUSD(usdBalance, options)
}

/**
 * The reconciliation fields a channel name carries, fixed by position:
 * `type-upstream-name-ratio-S/G-U<unit>-remark`. A missing segment keeps its
 * slot, so later segments never shift. Ratio and unit drive the comparison
 * with the upstream's own used quota.
 */
export type ChannelReconMeta = {
  /** Third segment; null when it is not a positive number. */
  ratio: number | null
  /** Fourth segment: S = private settlement, G = public, null = unmarked. */
  settlement: 'S' | 'G' | null
  /** Quota per unit in ten-thousands from `U<number>`; defaults to ours (50). */
  unit: number
}

const DEFAULT_UPSTREAM_UNIT_WAN = 50
const SETTLEMENT_INDEX = 3
const UNIT_INDEX = 4

export function parseChannelReconMeta(
  name: string | null | undefined
): ChannelReconMeta {
  const result: ChannelReconMeta = {
    ratio: null,
    settlement: null,
    unit: DEFAULT_UPSTREAM_UNIT_WAN,
  }
  if (!name) return result

  const parts = name.split('-')
  const ratio = Number((parts[2] || '').trim())
  if (Number.isFinite(ratio) && ratio > 0) result.ratio = ratio

  const settlement = (parts[SETTLEMENT_INDEX] || '').trim().toUpperCase()
  if (settlement === 'S' || settlement === 'G') result.settlement = settlement

  const unitMatch = /^[Uu](\d+(?:\.\d+)?)$/.exec(
    (parts[UNIT_INDEX] || '').trim()
  )
  if (unitMatch) {
    const unit = Number(unitMatch[1])
    if (Number.isFinite(unit) && unit > 0) result.unit = unit
  }
  return result
}

export type ChannelRecon = ChannelReconMeta & {
  /** This site's used quota (ratio 1). */
  local: number
  /** The raw used quota the upstream reported. */
  upstreamRaw: number
  /** Upstream quota converted to this site's quota scale and divided by ratio. */
  upstreamAdjusted: number
  /** Upstream quota in USD, using the upstream's own unit price. */
  upstreamUsd: number
  /** upstreamAdjusted − local; positive loses money. */
  error: number
  /** local − upstreamAdjusted. */
  profit: number
  /** profit / local; null when nothing was used here. */
  profitRate: number | null
  /** local × ratio: what the upstream settles. */
  amount: number
  hasUpstream: boolean
}

export function computeChannelRecon(
  channel: Pick<Channel, 'name' | 'used_quota' | 'upstream_used_quota'>
): ChannelRecon {
  const local = channel.used_quota || 0
  const upstreamRaw = channel.upstream_used_quota || 0
  const meta = parseChannelReconMeta(channel.name)
  const ratio = meta.ratio ?? 1
  const unit = meta.unit
  // Upstream quota → this site's quota: × our unit price / theirs.
  const upstreamLocal = (upstreamRaw * DEFAULT_UPSTREAM_UNIT_WAN) / unit
  const upstreamAdjusted = upstreamLocal / ratio
  const profit = local - upstreamAdjusted
  return {
    ...meta,
    local,
    upstreamRaw,
    upstreamAdjusted,
    upstreamUsd: upstreamRaw / (unit * 10000),
    error: upstreamAdjusted - local,
    profit,
    profitRate: local > 0 ? profit / local : null,
    amount: local * ratio,
    hasUpstream: upstreamRaw > 0,
  }
}
