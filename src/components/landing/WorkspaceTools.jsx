import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'

/**
 * One drawing per tool, each showing what that tool does. The `data-live` part
 * is the step, winner, run or bar in play, and turns red with its row.
 */
const GLYPHS = {
  workflows: (
    <>
      <path d="M32 32h16M80 32h16" />
      <rect x="4" y="20" width="28" height="24" />
      <rect x="48" y="20" width="32" height="24" data-live="stroke" />
      <rect x="96" y="20" width="28" height="24" />
      <path d="M58 32h12M66 28l4 4-4 4" data-live="stroke" />
    </>
  ),
  comparison: (
    <>
      {[4, 36, 68, 100].map((x, i) => (
        <g key={x}>
          <rect x={x} y="8" width="24" height="48" data-live={i === 2 ? 'stroke' : undefined} />
          <path
            d={`M${x + 6} 18h12M${x + 6} 26h${[8, 12, 12, 6][i]}M${x + 6} 34h${[12, 6, 12, 10][i]}`}
            data-live={i === 2 ? 'stroke' : undefined}
          />
        </g>
      ))}
      <path d="M75 46l4 4 7-8" data-live="stroke" />
    </>
  ),
  automations: (
    <>
      <path d="M4 44h120" />
      {[12, 38, 64, 90, 116].map((x) => (
        <path key={x} d={`M${x} 38v12`} />
      ))}
      <rect x="33" y="18" width="10" height="10" />
      <rect
        x="85"
        y="18"
        width="10"
        height="10"
        fill="currentColor"
        data-live="fill"
        stroke="none"
      />
      <path d="M38 28v10" />
      <path d="M90 28v10" data-live="stroke" />
    </>
  ),
  analytics: (
    <>
      <path d="M4 56h120" />
      {[
        [10, 22],
        [32, 14],
        [54, 30],
        [98, 26],
      ].map(([x, h]) => (
        <rect key={x} x={x} y={56 - h} width="14" height={h} />
      ))}
      <rect
        x="76"
        y="12"
        width="14"
        height="44"
        fill="currentColor"
        stroke="none"
        data-live="fill"
      />
    </>
  ),
}

const TOOLS = [
  {
    id: 'workflows',
    title: 'Workflows',
    to: '/workflows',
    text: 'Chain agents so one hands its output to the next. Start from a template or build your own.',
  },
  {
    id: 'comparison',
    title: 'Model comparison',
    to: '/battle',
    text: 'Send one prompt to several providers in Battle Mode, read the answers together and pick a winner.',
  },
  {
    id: 'automations',
    title: 'Automations',
    to: '/automations',
    text: 'Put an agent on a schedule, then check each run and what it returned.',
  },
  {
    id: 'analytics',
    title: 'Analytics',
    to: '/analytics',
    text: 'See which agents you use, how often they run and what they cost.',
  },
]

export default function WorkspaceTools() {
  return (
    <ul className="border-t border-zinc-900 dark:border-text-muted">
      {TOOLS.map((tool) => (
        <li key={tool.id} className="index-row group">
          <Link
            to={tool.to}
            className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-2 py-6 pl-4 pr-3 focus-visible:-outline-offset-2 sm:grid-cols-[128px_1fr_auto] sm:gap-x-8 sm:pl-5 sm:pr-5 xl:grid-cols-[128px_17rem_1fr_auto]"
          >
            <svg
              viewBox="0 0 128 64"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
              className="tool-glyph hidden h-16 w-32 text-zinc-500 sm:row-span-2 sm:block xl:row-span-1 dark:text-text-muted"
            >
              {GLYPHS[tool.id]}
            </svg>
            <span className="font-display text-2xl font-semibold tracking-[-0.015em] text-zinc-900 sm:text-[1.75rem] dark:text-text-primary">
              {tool.title}
            </span>
            <span className="col-start-1 max-w-[60ch] text-[15px] leading-relaxed text-zinc-600 sm:col-start-2 xl:col-start-3 dark:text-text-secondary">
              {tool.text}
            </span>
            <ArrowRight
              size={20}
              aria-hidden="true"
              className="col-start-2 row-span-2 row-start-1 text-zinc-400 group-hover:text-accent sm:col-start-3 xl:col-start-4 xl:row-span-1 dark:text-text-muted dark:group-hover:text-accent-ink"
            />
          </Link>
        </li>
      ))}
    </ul>
  )
}
