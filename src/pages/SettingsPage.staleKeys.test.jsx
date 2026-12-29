import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import SettingsPage from './SettingsPage'
import {
  saveGlobalKeys,
  recordKeyUsage,
  getKeyUsageMetadata,
  getStaleGlobalKeys,
  getGlobalKeys,
} from '../lib/globalKeys'

vi.mock('../lib/automationsService', () => ({
  clearAutomationKeys: vi.fn().mockResolvedValue(0),
}))

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000

describe('SettingsPage stale API key tracking and cleanup (#320)', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
  })

  it('records last-used timestamps and displays honest status labels', () => {
    saveGlobalKeys({ openai: 'sk-active-1234', anthropic: 'sk-ant-unused-5678' })
    recordKeyUsage('openai', 'sk-active-1234')

    const meta = getKeyUsageMetadata()
    expect(meta.openai.lastUsedAt).toBeTypeOf('number')
    expect(meta.anthropic.lastUsedAt).toBeNull()

    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    )

    expect(screen.getByText('Used today')).toBeTruthy()
    expect(screen.getByText('Never used')).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Unused API keys' })).toBeNull()
  })

  it('groups keys unused for months and lets the user remove them easily', async () => {
    saveGlobalKeys({
      openai: 'sk-fresh-1234',
      anthropic: 'sk-ant-stale-5678',
      gemini: 'AIza-stale-9999',
    })

    const now = Date.now()
    recordKeyUsage('openai', 'sk-fresh-1234', now)
    localStorage.setItem(
      'OpenAgents_key_meta',
      JSON.stringify({
        openai: { savedAt: now, lastUsedAt: now },
        anthropic: { savedAt: now - NINETY_DAYS_MS, lastUsedAt: now - NINETY_DAYS_MS },
        gemini: { savedAt: now - NINETY_DAYS_MS, lastUsedAt: null },
      })
    )

    expect(getStaleGlobalKeys().map((k) => k.provider)).toEqual(['anthropic', 'gemini'])

    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    )

    const staleGroup = screen.getByRole('region', { name: 'Unused API keys' })
    expect(staleGroup).toBeTruthy()
    expect(screen.getByText('Unused for 3 months')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Remove all unused' }))

    await waitFor(() => {
      const remaining = getGlobalKeys()
      expect(remaining.openai).toBe('sk-fresh-1234')
      expect(remaining.anthropic).toBe('')
      expect(remaining.gemini).toBe('')
    })
  })
})
