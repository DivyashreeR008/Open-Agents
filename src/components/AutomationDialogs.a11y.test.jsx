import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CreateAutomationModal from './CreateAutomationModal'
import ScheduleAgentModal from './ScheduleAgentModal'
import { expectNoA11yViolations } from '../test/a11y'

const catalogue = vi.hoisted(() => ({
  agents: [
    {
      id: 'agent-a',
      name: 'Research Agent',
      description: 'Finds sources',
      category: 'Research',
      provider: 'openai',
      systemPrompt: 'Research.',
      inputs: [{ id: 'topic', label: 'Topic', type: 'text' }],
    },
  ],
}))

vi.mock('../lib/useAgents', () => ({ useAgents: () => catalogue }))
vi.mock('../lib/useApiKey', () => ({ useApiKey: () => ({ apiKey: '' }) }))

const agent = { id: 'seo', name: 'SEO Agent', category: 'Marketing', systemPrompt: 'x', inputs: [] }

const dialogs = [
  {
    name: 'create automation',
    title: 'Schedule AI Agent Autopilot',
    closeName: 'Close schedule dialog',
    render: (open, onClose) => <CreateAutomationModal isOpen={open} onClose={onClose} />,
  },
  {
    name: 'schedule agent',
    title: 'Schedule Agent Autopilot',
    closeName: 'Close schedule dialog',
    render: (open, onClose) =>
      open ? (
        <ScheduleAgentModal
          agent={agent}
          inputs={{}}
          provider="openai"
          apiKey=""
          onSchedule={() => {}}
          onClose={onClose}
        />
      ) : null,
  },
]

// A page with a button that opens the dialog, as the real pages do.
function Harness({ dialog, onClosed }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button onClick={() => setOpen(true)}>Open dialog</button>
      <button>Other page control</button>
      {dialog.render(open, () => {
        setOpen(false)
        onClosed?.()
      })}
    </div>
  )
}

describe.each(dialogs)('$name dialog', (dialog) => {
  async function open() {
    const user = userEvent.setup()
    const onClosed = vi.fn()
    const view = render(<Harness dialog={dialog} onClosed={onClosed} />)
    const opener = screen.getByRole('button', { name: 'Open dialog' })
    opener.focus()
    await user.click(opener)
    return { user, onClosed, opener, ...view }
  }

  it('is announced as a modal dialog with a name', async () => {
    await open()
    const modal = screen.getByRole('dialog', { name: dialog.title })
    expect(modal).toHaveAttribute('aria-modal', 'true')
  })

  it('moves focus inside when it opens', async () => {
    await open()
    const modal = screen.getByRole('dialog')
    expect(modal.contains(document.activeElement)).toBe(true)
  })

  it('wraps Tab from the last control to the first and Shift+Tab back to the last', async () => {
    const { user } = await open()
    const modal = screen.getByRole('dialog')
    const controls = [
      ...modal.querySelectorAll('button:not([disabled]), input:not([disabled]), select, textarea'),
    ]
    const first = controls[0]
    const last = controls[controls.length - 1]

    last.focus()
    await user.tab()
    expect(first).toHaveFocus()

    await user.tab({ shift: true })
    expect(last).toHaveFocus()
  })

  it('hides the page behind it from assistive technology', async () => {
    await open()
    expect(screen.queryByRole('button', { name: 'Other page control' })).toBeNull()
  })

  it('closes on Escape and gives focus back to the control that opened it', async () => {
    const { user, onClosed, opener } = await open()
    await user.keyboard('{Escape}')
    expect(onClosed).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(opener).toHaveFocus()
  })

  it('closes from its close button and gives focus back', async () => {
    const { user, onClosed, opener } = await open()
    const modal = screen.getByRole('dialog')
    await user.click(within(modal).getByRole('button', { name: dialog.closeName }))
    expect(onClosed).toHaveBeenCalledTimes(1)
    expect(opener).toHaveFocus()
  })

  it('has no accessibility violations while open', async () => {
    await open()
    await expectNoA11yViolations(screen.getByRole('dialog'))
  })
})

describe('create automation dialog when closed', () => {
  it('renders nothing and does not react to Escape', async () => {
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<CreateAutomationModal isOpen={false} onClose={onClose} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('names the edit dialog and its close button for the edited automation', () => {
    render(
      <CreateAutomationModal
        isOpen
        onClose={() => {}}
        initialData={{
          id: 'auto_1',
          name: 'Digest',
          agentId: 'agent-a',
          provider: 'openai',
          model: 'gpt-4o',
          schedule: 'daily',
          inputs: {},
        }}
      />
    )
    expect(screen.getByRole('dialog', { name: 'Edit Scheduled Automation' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close edit automation dialog' })).toBeInTheDocument()
  })
})
