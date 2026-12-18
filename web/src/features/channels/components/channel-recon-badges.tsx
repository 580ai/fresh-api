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
import { Info } from 'lucide-react'
import type { ReactNode } from 'react'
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
import { cn } from '@/lib/utils'

import { computeChannelRecon, type ChannelRecon } from '../lib/channel-balance'
import type { Channel, ChannelBalanceDetail } from '../types'
import { ChannelBalanceDetails } from './channel-balance-details'

type ChannelReconBadgesProps = {
  channel: Channel
  sensitiveVisible: boolean
  isUpdating: boolean
  /** Table cells spell out the currency symbol; cards keep them compact. */
  showSymbol?: boolean
  /** Table cells keep all three values on one line; cards may wrap. */
  nowrap?: boolean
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

/**
 * Hover explanation for the 已用/误差/金额 column label. Shared by the table
 * header and the card view label so both views explain the same rules.
 */
export function ChannelReconHelp(props: { children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={
            <span className='inline-flex cursor-help items-center gap-1'>
              {props.children}
              <Info className='h-3 w-3 opacity-60' />
            </span>
          }
        />
        <TooltipContent className='max-w-xs'>
          <p className='whitespace-pre-line text-xs leading-relaxed'>
            {t(
              '已用：本站消耗（1倍率）。\n误差：上游已用×单位折算÷倍率 − 本站已用。>0 亏钱→红，≤0 赚钱→黑。\n金额：本站已用×倍率（折成上游结算额）。对私→红，对公/未标注→黑。\n命名规范（位置固定）：类型-上游名称-倍率-S/G-单位，之后再接任意备注（如日期）。\n第3段倍率；第4段 S=对私 / G=对公；第5段单位写成 U<数值>（上游 quota 单价，万），省略默认 U50（本站恒为 50w，即不折算），如 U100 表示 100w；第6段起忽略。\n省略某段时留空段占位，如 oaiaz-自家-2.5--U100-9/21，后面的段不会前移。\n悬停单元格可见上游原始已用、单位折算、利润与利润率。数据来自定时/批量核对。'
            )}
          </p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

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
      className={cn(
        'inline-flex items-center gap-1',
        props.nowrap ? 'flex-nowrap' : 'flex-wrap',
        props.onClick ? 'cursor-pointer' : 'cursor-help'
      )}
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
