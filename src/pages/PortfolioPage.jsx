import { Link } from 'react-router-dom'
import { ArrowRight, Mail } from 'lucide-react'

import cockpit from '../assets/photos/tools-cockpit.webp'
import cockpitSmall from '../assets/photos/tools-cockpit-small.webp'
import GitHubIcon from '../components/GitHubIcon'
import AgentFinder from '../components/landing/AgentFinder'
import CategoryDirectory from '../components/landing/CategoryDirectory'
import WorkspaceTools from '../components/landing/WorkspaceTools'
import { useAgents } from '../lib/useAgents'
import { useDocumentTitle } from '../lib/useDocumentTitle'

const REPO_URL = 'https://github.com/DivyashreeR008/Open-Agents'

const sectionHeading =
  'font-display text-[clamp(1.75rem,3.4vw,2.5rem)] font-bold leading-[1.05] tracking-[-0.025em] [word-spacing:0.04em] text-zinc-900 text-balance dark:text-text-primary'

export default function PortfolioPage() {
  useDocumentTitle('OpenAgents')

  const { agents, loading = false, error = null, reloadAgents, catalogSize } = useAgents()
  const agentCount = agents.length || catalogSize || 0

  const stack = [
    ['Frontend', 'React 19, Vite 8, Tailwind CSS 4'],
    ['Routing', 'React Router 7, lazy-loaded routes'],
    ['Backend', 'Supabase for Postgres, auth and storage'],
    [
      'Agents',
      `${agentCount} ${agentCount === 1 ? 'definition' : 'definitions'}, one file each, collected at build time`,
    ],
    ['Testing', 'Vitest'],
  ]

  return (
    <div className="mx-auto max-w-[1240px]">
      <header className="grid gap-x-12 gap-y-6 pb-8 pt-4 sm:pt-6 xl:grid-cols-[auto_minmax(0,24rem)] xl:items-end xl:justify-between">
        <h1 className="font-display text-[clamp(2.75rem,7.4vw,5.5rem)] font-extrabold leading-[0.96] tracking-[-0.04em] [word-spacing:0.06em] text-zinc-900 dark:text-text-primary">
          <span className="hero-line">Find the agent.</span>{' '}
          <span className="hero-line" style={{ '--i': 1 }}>
            Give it the work.
          </span>
        </h1>
        <div>
          <p className="max-w-[46ch] text-base leading-relaxed text-zinc-600 text-pretty dark:text-text-secondary">
            {agentCount} ready-made {agentCount === 1 ? 'agent' : 'agents'} for specific jobs. Open
            one, fill in its form and run it from your browser with your own API key.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/agents" className="btn-primary h-11 px-5 text-[15px]">
              Browse agents
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link to="/workflows/build" className="btn-secondary h-11 px-5 text-[15px]">
              Build a workflow
            </Link>
          </div>
        </div>
      </header>

      <AgentFinder
        agents={agents}
        loading={loading}
        error={error}
        onRetry={reloadAgents}
        catalogSize={catalogSize}
      />

      <section aria-labelledby="categories-heading" className="pt-20 sm:pt-28">
        <h2 id="categories-heading" className={sectionHeading}>
          Browse by category
        </h2>
        <div className="mt-6">
          <CategoryDirectory agents={agents} />
        </div>
      </section>

      <section id="tools" aria-labelledby="tools-heading" className="scroll-mt-16 pt-20 sm:pt-28">
        <div className="relative flex h-56 items-end overflow-hidden bg-surface-card sm:h-80">
          <picture>
            <source media="(max-width: 639px)" srcSet={cockpitSmall} />
            <img
              src={cockpit}
              alt=""
              width="1600"
              height="560"
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover"
            />
          </picture>
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-linear-to-tr from-black from-15% via-black/55 to-transparent"
          />
          <h2
            id="tools-heading"
            className="relative max-w-[14ch] p-5 font-display text-[clamp(1.75rem,4.4vw,3.25rem)] font-bold leading-[1.02] tracking-[-0.025em] text-white text-balance sm:p-8"
          >
            When one agent is not enough
          </h2>
        </div>
        <div>
          <WorkspaceTools />
        </div>
      </section>

      <section
        id="stack"
        aria-labelledby="source-heading"
        className="grid scroll-mt-16 gap-x-16 gap-y-10 pt-20 sm:pt-28 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]"
      >
        <div>
          <h2 id="source-heading" className={sectionHeading}>
            Read the source, then run your own
          </h2>
          <p className="mt-5 max-w-[56ch] text-base leading-relaxed text-zinc-600 text-pretty dark:text-text-secondary">
            OpenAgents is MIT licensed. Prompts go from your browser to the provider you choose, and
            every agent is a plain file you can read, change or add to.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary h-11 px-4"
            >
              <GitHubIcon size={16} /> DivyashreeR008/Open-Agents
              <span className="sr-only">(opens in new tab)</span>
            </a>
            <a href="mailto:hello@openagents.dev" className="btn-ghost h-11 px-4">
              <Mail size={16} aria-hidden="true" /> hello@openagents.dev
            </a>
          </div>
        </div>

        <dl className="border-t border-zinc-200 dark:border-border">
          {stack.map(([term, detail]) => (
            <div
              key={term}
              className="grid grid-cols-[6rem_1fr] gap-4 border-b border-zinc-200 py-3.5 text-[15px] sm:grid-cols-[9rem_1fr] dark:border-border"
            >
              <dt className="text-zinc-500 dark:text-text-muted">{term}</dt>
              <dd className="text-zinc-900 dark:text-text-primary">{detail}</dd>
            </div>
          ))}
        </dl>
      </section>

      <footer className="mt-20 flex flex-wrap items-center gap-x-6 border-t border-zinc-200 pb-20 pt-3 text-[13px] text-zinc-600 sm:mt-28 dark:border-border dark:text-text-secondary">
        <span className="mr-auto py-3">© {new Date().getFullYear()} OpenAgents</span>
        {[
          ['About', '/about'],
          ['Privacy', '/privacy'],
          ['Terms', '/terms'],
        ].map(([label, to]) => (
          <Link
            key={to}
            to={to}
            className="inline-flex min-h-11 items-center underline-offset-4 hover:text-black hover:underline dark:hover:text-white"
          >
            {label}
          </Link>
        ))}
      </footer>
    </div>
  )
}
