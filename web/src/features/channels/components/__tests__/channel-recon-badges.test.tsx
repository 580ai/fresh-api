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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import type { TaskPluginOption } from '../../api'
import { channelSchema } from '../../types'
import { ChannelRowActionsLayoutContext } from '../channel-row-actions-context'
import { BalanceCell } from '../channels-columns'
import { ChannelsProvider } from '../channels-provider'

const originalAuth = useAuthStore.getState().auth
let client: QueryClient
const pluginOptions: TaskPluginOption[] = [
  { key: 'with-balance', name: 'With balance', models: [], balance: true },
]

// The upstream unit is 100w while ours is 50w, and the name charges a 2×
// ratio against private settlement: 400k raw upstream quota becomes 200k on
// our scale, 100k after the ratio, while 300k of ours was used.
function reconChannel() {
  return channelSchema.parse({
    id: 7,
    name: 'openai-self-2-S-U100-2026',
    type: 1,
    key: '',
    status: 1,
    created_time: 1,
    test_time: 0,
    response_time: 0,
    balance: 3,
    balance_updated_time: 1_762_000_000,
    used_quota: 300_000,
    upstream_used_quota: 400_000,
    setting: JSON.stringify({ task_plugin_key: 'with-balance' }),
  })
}

function renderCardCell(channel: ReturnType<typeof reconChannel>) {
  return render(
    <QueryClientProvider client={client}>
      <ChannelsProvider>
        <ChannelRowActionsLayoutContext.Provider value='card'>
          <BalanceCell channel={channel} />
        </ChannelRowActionsLayoutContext.Provider>
      </ChannelsProvider>
    </QueryClientProvider>
  )
}

function renderTableCell(channel: ReturnType<typeof reconChannel>) {
  return render(
    <QueryClientProvider client={client}>
      <ChannelsProvider>
        <BalanceCell channel={channel} />
      </ChannelsProvider>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  useAuthStore.setState({
    auth: {
      ...originalAuth,
      user: { id: 1, username: 'root', role: ROLE.SUPER_ADMIN },
    },
  })
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/task_plugin_options') {
      return { data: { success: true, data: pluginOptions } }
    }
    throw new Error(`Unexpected GET ${url}`)
  })
})

afterEach(() => {
  cleanup()
  client.clear()
  useAuthStore.setState({ auth: originalAuth })
  vi.restoreAllMocks()
})

test('a card shows this site used, the signed upstream error and the settlement amount', () => {
  renderCardCell(reconChannel())

  expect(screen.getByText('0.6')).toBeVisible()
  expect(screen.getByText('-0.4')).toBeVisible()
  expect(screen.getByText('1.2')).toBeVisible()
})

test('the table shows the same trio with currency symbols', () => {
  renderTableCell(reconChannel())

  expect(screen.getByText('$0.6')).toBeVisible()
  expect(screen.getByText('-$0.4')).toBeVisible()
  expect(screen.getByText('$1.2')).toBeVisible()
})

test('hovering the card trio explains how the error and the settlement amount were derived', async () => {
  const user = userEvent.setup()
  renderCardCell(reconChannel())

  await user.hover(screen.getByText('0.6'))

  expect(await screen.findByText(/^Site used: \$0\.6$/)).toBeVisible()
  expect(screen.getByText(/^Upstream used \(raw\): \$0\.4$/)).toBeVisible()
  expect(screen.getByText(/^Upstream adjusted \(÷2\): \$0\.2$/)).toBeVisible()
  const tooltip = document.querySelector('[data-slot="tooltip-content"]')
  expect(tooltip).toHaveTextContent(/=\s*-\$0\.4\s*Profit/)
  expect(screen.getByText(/^Profit: \+\$0\.4 \(66\.7%\)$/)).toBeVisible()
  expect(
    screen.getByText(/^Settlement amount \(Private\): \$0\.6 × 2 = \$1\.2$/)
  ).toBeVisible()
})

test('without upstream data the error is a dash and the tooltip says so', async () => {
  const user = userEvent.setup()
  renderCardCell(
    channelSchema.parse({
      id: 8,
      name: 'openai-self',
      type: 1,
      key: '',
      status: 1,
      created_time: 1,
      test_time: 0,
      response_time: 0,
      balance: 3,
      balance_updated_time: 1_762_000_000,
      used_quota: 300_000,
      upstream_used_quota: 0,
      setting: JSON.stringify({ task_plugin_key: 'with-balance' }),
    })
  )

  expect(screen.getByText('-')).toBeVisible()
  await user.hover(screen.getByText('-'))
  expect(await screen.findByText('No upstream data')).toBeVisible()
  expect(
    await screen.findByText(
      /^Settlement amount \(Unmarked\): \$0\.6 × 1 = \$0\.6$/
    )
  ).toBeVisible()
})
