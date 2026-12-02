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
import { useTranslation } from 'react-i18next'

import { StatusBadge } from '@/components/status-badge'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  formatCurrencyFromUSD,
  formatQuotaWithCurrency,
  type CurrencyFormatOptions,
} from '@/lib/currency'

import { computeChannelRecon, type ChannelRecon } from '../lib/channel-balance'
import type { Channel, ChannelBalanceDetail } from '../types'
import { ChannelBalanceDetails } from './channel-balance-details'

type ChannelReconBadgesProps = {
  channel: Channel
  sensitiveVisible: boolean
  isUpdating: boolean
  /** Table cells spell out the currency symbol; cards keep them compact. */
  showSymbol?: boolean
  onClick?: () => void
  balanceDetail?: ChannelBalanceDetail | null
  /** Unix seconds of the last balance query; 0 when never queried. */
  balanceUpdatedTime?: number
}

const SENSITIVE_MASK = '••••'

const baseQuotaOptions = {
  digitsLarge: 2,
  digitsSmall: 4,
  abbreviate: false,
} as const

const fullQuotaOptions = {
  ...baseQuotaOptions,
  showSymbol: true,
} as const

function signedQuota(
  value: number,
  options: CurrencyFormatOptions = fullQuotaOptions
): string {
  let sign = ''
  if (value > 0) sign = '+'
  else if (value < 0) sign = '-'
  return `${sign}${formatQuotaWithCurrency(Math.abs(value), options)}`
}

/**
 * The classic console's 已用/误差/金额 trio for a channel row: this site's
 * used quota, the difference from the upstream's own used quota after its
 * unit and ratio, and the settlement amount. Hovering shows how each value
 * was derived.
 */
export function ChannelReconBadges(props: ChannelReconBadgesProps) {
  const { t } = useTranslation()
  const recon = computeChannelRecon(props.channel)
  const inlineQuotaOptions = {
    ...baseQuotaOptions,
    showSymbol: props.showSymbol ?? false,
  }
  const usedText = props.isUpdating
    ? t('Updating...')
    : formatQuotaWithCurrency(recon.local, inlineQuotaOptions)
  const errorText = recon.hasUpstream
    ? signedQuota(recon.error, inlineQuotaOptions)
    : '-'
  const amountText = formatQuotaWithCurrency(recon.amount, inlineQuotaOptions)

  const masked = SENSITIVE_MASK
  const badge = (
    <span
      className={
        props.onClick
          ? 'inline-flex cursor-pointer flex-wrap items-center gap-1'
          : 'inline-flex cursor-help flex-wrap items-center gap-1'
      }
      onClick={props.onClick}
    >
      <StatusBadge
        label={props.sensitiveVisible ? usedText : masked}
        variant='neutral'
        size='sm'
        copyable={false}
        showDot={false}
      />
      <StatusBadge
        label={props.sensitiveVisible ? errorText : masked}
        variant={recon.hasUpstream && recon.error > 0 ? 'danger' : 'neutral'}
        size='sm'
        copyable={false}
        showDot={false}
      />
      <StatusBadge
        label={props.sensitiveVisible ? amountText : masked}
        variant={recon.settlement === 'S' ? 'danger' : 'neutral'}
        size='sm'
        copyable={false}
        showDot={false}
      />
    </span>
  )

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger render={badge} />
        <TooltipContent className='flex-col items-start'>
          {props.sensitiveVisible ? (
            <ReconDetails recon={recon} />
          ) : (
            <p>{`${t('Used:')} ${masked}`}</p>
          )}
          {props.sensitiveVisible &&
            (props.balanceDetail || props.balanceUpdatedTime) && (
              <ChannelBalanceDetails
                result={props.balanceDetail}
                updatedTime={props.balanceUpdatedTime}
              />
            )}
          {props.onClick && <p>{t('Click to update balance')}</p>}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

function ReconDetails({ recon }: { recon: ChannelRecon }) {
  const { t } = useTranslation()
  let errorTone = t('Flat')
  if (recon.error > 0) errorTone = t('Loss')
  else if (recon.error < 0) errorTone = t('Profit')
  let settlementLabel = t('Unmarked')
  if (recon.settlement === 'S') settlementLabel = t('Private')
  else if (recon.settlement === 'G') settlementLabel = t('Public')
  const ratioText =
    recon.ratio === null ? t('Unrecognized (use 1)') : `÷${recon.ratio}`
  const rateText =
    recon.profitRate === null
      ? ''
      : ` (${(recon.profitRate * 100).toFixed(1)}%)`

  return (
    <div className='space-y-0.5 text-xs'>
      <div>
        {t('Site used')}:{' '}
        {formatQuotaWithCurrency(recon.local, fullQuotaOptions)}
      </div>
      {recon.hasUpstream ? (
        <>
          <div>
            {t('Upstream used (raw)')}:{' '}
            {formatCurrencyFromUSD(recon.upstreamUsd)}
          </div>
          <div>
            {t('Upstream adjusted')} ({ratioText}):{' '}
            {formatQuotaWithCurrency(recon.upstreamAdjusted, fullQuotaOptions)}
          </div>
          <div>
            {t('Error')}:{' '}
            {formatQuotaWithCurrency(recon.upstreamAdjusted, fullQuotaOptions)}{' '}
            − {formatQuotaWithCurrency(recon.local, fullQuotaOptions)} ={' '}
            <b>{signedQuota(recon.error)}</b> {errorTone}
          </div>
          <div>
            {t('Profit')}: {signedQuota(recon.profit)}
            {rateText}
          </div>
        </>
      ) : (
        <div>{t('No upstream data')}</div>
      )}
      <div>
        {t('Settlement amount')} ({settlementLabel}):{' '}
        {formatQuotaWithCurrency(recon.local, fullQuotaOptions)} ×{' '}
        {recon.ratio ?? 1} ={' '}
        {formatQuotaWithCurrency(recon.amount, fullQuotaOptions)}
      </div>
    </div>
  )
}
