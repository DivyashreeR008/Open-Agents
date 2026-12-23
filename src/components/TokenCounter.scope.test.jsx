import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  useTokenCounter: vi.fn(),
  getContextWindow: vi.fn(),
}))

vi.mock('../lib/useTokenCounter', () => ({ useTokenCounter: mocks.useTokenCounter }))
vi.mock('../lib/modelPricing', () => ({ getContextWindow: mocks.getContextWindow }))

import TokenCounter from './TokenCounter'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.useTokenCounter.mockReturnValue({ tokens: 1200, isEstimating: false })
  mocks.getContextWindow.mockReturnValue(128000)
})

describe('TokenCounter estimate scope', () => {
  it('says which text the estimate covers', () => {
    render(<TokenCounter value="hello" modelId="gpt-4o" scope="this input" />)

    expect(
      screen.getByRole('status', {
        name: `Estimated ${(1200).toLocaleString()} tokens in this input of ${(128000).toLocaleString()}`,
      })
    ).toBeInTheDocument()
  })

  it('keeps the plain label when no scope is given', () => {
    render(<TokenCounter value="hello" modelId="gpt-4o" />)

    expect(
      screen.getByRole('status', {
        name: `Estimated ${(1200).toLocaleString()} tokens of ${(128000).toLocaleString()}`,
      })
    ).toBeInTheDocument()
  })
})
