import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ScheduleAgentModal from './ScheduleAgentModal'

const service = vi.hoisted(() => ({ createAutomation: vi.fn() }))

vi.mock('../lib/automationsService', () => ({
  SCHEDULE_PRESETS: [
    { value: 'hourly', label: 'Every hour' },
    { value: 'daily', label: 'Every day (9:00 AM)' },
    { value: 'weekly', label: 'Every week (Mon 9:00 AM)' },
  ],
  createAutomation: service.createAutomation,
}))

const agent = {
  id: 'fallback-agent',
  name: 'Fallback Agent',
  category: 'Research',
  systemPrompt: 'Research carefully.',
}

beforeEach(() => {
  service.createAutomation.mockReset()
  service.createAutomation.mockResolvedValue({})
})

describe('ScheduleAgentModal unsupported provider', () => {
  it('explains that the model is unsupported and blocks activation', async () => {
    const user = userEvent.setup()
    const onSchedule = vi.fn()
    const onClose = vi.fn()

    render(
      <ScheduleAgentModal
        agent={agent}
        inputs={{}}
        provider="unknown-provider"
        apiKey="sk-ready"
        onSchedule={onSchedule}
        onClose={onClose}
      />
    )

    const model = screen.getByLabelText('Model')
    expect(model).toHaveValue('gpt-4o')
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The selected model "gpt-4o" is not supported by unknown-provider.'
    )
    const activate = screen.getByRole('button', { name: /Activate Autopilot/i })
    expect(activate).toBeDisabled()

    await user.click(activate)

    expect(service.createAutomation).not.toHaveBeenCalled()
    expect(onSchedule).not.toHaveBeenCalled()
  })
})
