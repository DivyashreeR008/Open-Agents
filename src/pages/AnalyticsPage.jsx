import { Suspense, lazy, useState, useMemo, useId } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BarChart3,
  Activity,
  Users,
  Flame,
  Zap,
  TrendingUp,
  ArrowRight,
  Trash2,
  Bot,
  Trophy,
  Calendar,
  Clock,
  Target,
  Download,
  Filter,
} from 'lucide-react'
import { useAnalytics } from '../lib/useAnalytics'
import { useSessionSpend } from '../lib/useSessionSpend'
import { describeEstimatedRuns } from '../lib/tokenUsageSource'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import ConfirmDialog from '../components/ConfirmDialog'
import { formatCost } from '../lib/formatting'

const AnalyticsSpendSection = lazy(() => import('../components/AnalyticsSpendSection'))
const EMPTY_RUNS = []

// ── Provider colors ─────────────────────────────────────────────────────────
const PROVIDER_COLORS = {
  openai: { color: '#D4D4D4', label: 'OpenAI' },
  anthropic: { color: '#C7C7C7', label: 'Anthropic' },
  gemini: { color: '#B8B8B8', label: 'Gemini' },
  openrouter: { color: '#9E9E9E', label: 'OpenRouter' },
  unknown: { color: '#737373', label: 'Unknown' },
}

// ── Category color mapping (matches HomePage categoryMeta) ───────────────────
const CATEGORY_COLORS = {
  Productivity: 'bg-zinc-400',
  Research: 'bg-zinc-400',
  Marketing: 'bg-zinc-400',
  Engineering: 'bg-zinc-400',
  HR: 'bg-zinc-400',
  Business: 'bg-zinc-400',
  Education: 'bg-zinc-400',
  Legal: 'bg-zinc-400',
  Design: 'bg-zinc-400',
  Product: 'bg-zinc-400',
  'Developer Tools': 'bg-zinc-400',
  DevOps: 'bg-zinc-400',
  Finance: 'bg-zinc-400',
  Healthcare: 'bg-zinc-400',
  Sales: 'bg-zinc-400',
  Cybersecurity: 'bg-zinc-400',
  'Data Science': 'bg-zinc-400',
  Gaming: 'bg-zinc-400',
  'Real Estate': 'bg-zinc-400',
  Web3: 'bg-zinc-400',
}
const DEFAULT_CATEGORY_COLOR = 'bg-zinc-500'

// ── Time range options ──────────────────────────────────────────────────────
const TIME_RANGES = [
  { value: 'all', label: 'All Time' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: '90d', label: 'Last 90 Days' },
]

function getTimeRangeLabel(timeRange) {
  return TIME_RANGES.find((range) => range.value === timeRange)?.label || 'All Time'
}

function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`
}

// ── Heatmap intensity ───────────────────────────────────────────────────────
function getHeatmapIntensity(count) {
  if (count === 0) return 'bg-gray-100 dark:bg-white/5'
  if (count <= 2) return 'bg-zinc-200 dark:bg-zinc-500/25'
  if (count <= 5) return 'bg-zinc-400 dark:bg-zinc-500/50'
  return 'bg-zinc-600 dark:bg-zinc-400/80'
}

// ═════════════════════════════════════════════════════════════════════════════
// Main Page
// ═════════════════════════════════════════════════════════════════════════════

export default function AnalyticsPage() {
  useDocumentTitle('Dashboard')
  const navigate = useNavigate()
  const [timeRange, setTimeRange] = useState('all')
  const [confirmingClear, setConfirmingClear] = useState(false)
  const { stats, clearAnalytics } = useAnalytics(timeRange)
  const {
    runs: spendRuns = EMPTY_RUNS,
    totalSpend = 0,
    costSummary: sessionCostSummary = null,
  } = useSessionSpend()
  const totalTokens = useMemo(
    () => spendRuns.reduce((sum, r) => sum + (r.inputTokens || 0) + (r.outputTokens || 0), 0),
    [spendRuns]
  )
  const timeRangeLabel = getTimeRangeLabel(timeRange)

  const handleConfirmedClear = () => {
    clearAnalytics()
    setConfirmingClear(false)
  }

  // ── Empty state ───────────────────────────────────────────────────────────
  if (stats.totalRuns === 0 && timeRange === 'all') {
    return (
      <div className="animate-fade-in max-w-4xl mx-auto">
        <PageHeader
          onClear={() => setConfirmingClear(true)}
          hasData={false}
          timeRange={timeRange}
          setTimeRange={setTimeRange}
        />
        <div className=" border p-12 text-center flex flex-col items-center gap-4 dark:bg-surface-card dark:border-border bg-white border-gray-200">
          <div
            aria-hidden="true"
            className="w-16 h-16 bg-zinc-500/10 flex items-center justify-center"
          >
            <BarChart3 size={32} className="text-zinc-900 dark:text-white" />
          </div>
          <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary">
            No analytics yet
          </h2>
          <p className="text-sm dark:text-text-secondary text-gray-500 max-w-md leading-relaxed">
            Run a few agents and your usage stats will automatically appear here — top agents,
            provider breakdown, activity streaks, and more.
          </p>
          <button
            type="button"
            onClick={() => navigate('/agents')}
            className="inline-flex items-center gap-2 h-8 px-3 text-sm font-semibold bg-black text-white hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200 transition-all duration-200 active:scale-[0.97] mt-2"
          >
            <Zap size={16} aria-hidden="true" />
            Run an Agent
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>

        {/* Session spend can exist even with no recorded analytics events
            (e.g. analytics was cleared but session spend wasn't) */}
        {spendRuns.length > 0 && (
          <SectionCard
            title="Token Usage & Cost (This Session)"
            icon={<Zap size={16} />}
            delay={200}
          >
            <TokenUsageSection runs={spendRuns} totalTokens={totalTokens} totalSpend={totalSpend} />
          </SectionCard>
        )}

        {confirmingClear && (
          <ConfirmDialog
            title="Clear analytics data?"
            description="This removes all stored analytics usage records. Recent run history and agent ratings are not affected."
            confirmLabel="Clear analytics"
            onConfirm={handleConfirmedClear}
            onClose={() => setConfirmingClear(false)}
          />
        )}
      </div>
    )
  }

  // ── Filtered-empty state (has data but not in this range) ─────────────────
  if (stats.totalRuns === 0 && timeRange !== 'all') {
    return (
      <div className="animate-fade-in max-w-5xl mx-auto">
        <PageHeader
          onClear={() => setConfirmingClear(true)}
          hasData={true}
          timeRange={timeRange}
          setTimeRange={setTimeRange}
        />
        <div className=" border p-12 text-center flex flex-col items-center gap-4 dark:bg-surface-card dark:border-border bg-white border-gray-200">
          <div
            aria-hidden="true"
            className="w-14 h-14 bg-zinc-500/10 flex items-center justify-center"
          >
            <Filter size={28} className="text-zinc-500" />
          </div>
          <h2 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary">
            No data in this range
          </h2>
          <p className="text-sm dark:text-text-secondary text-gray-500 max-w-md leading-relaxed">
            No agent runs found in the selected time range ({timeRangeLabel}). Try selecting a
            broader range or "All Time".
          </p>
          <button
            type="button"
            onClick={() => setTimeRange('all')}
            className="inline-flex items-center gap-2 h-8 px-3 text-sm font-semibold text-zinc-900 border border-zinc-500/40 hover:bg-zinc-500/10 dark:text-white dark:border-white/40 transition-all duration-200 active:scale-[0.97] mt-2"
          >
            Show All Time
          </button>
        </div>

        {/* Session spend is not filtered by time range, so it can still
            be shown here even when the selected range has no runs */}
        {spendRuns.length > 0 && (
          <SectionCard
            title="Token Usage & Cost (This Session)"
            icon={<Zap size={16} />}
            delay={200}
          >
            <p className="mb-3 text-xs dark:text-text-secondary text-gray-600">
              No runs were recorded in {timeRangeLabel}. The Navbar session counter tracks
              cumulative session spending and may differ from this range.
            </p>
            <TokenUsageSection runs={spendRuns} totalTokens={totalTokens} totalSpend={totalSpend} />
          </SectionCard>
        )}
      </div>
    )
  }

  return (
    <div className="animate-fade-in max-w-5xl mx-auto">
      <PageHeader
        onClear={() => setConfirmingClear(true)}
        hasData={true}
        timeRange={timeRange}
        setTimeRange={setTimeRange}
      />

      {stats.provenance && (
        <p className="text-sm text-gray-600 dark:text-text-secondary mb-4">
          Run origins: {stats.provenance.imported} imported from history ·{' '}
          {stats.provenance.recorded} recorded by analytics · {stats.provenance.unknown} unknown.
          Older entries may not have an origin marker. Activity totals include every run; breakdown
          percentages use only runs with known metadata.
        </p>
      )}

      {/* ── Primary Stat Cards ── */}
      <section aria-label={`Primary metrics (${timeRangeLabel})`}>
        <ul className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6 list-none">
          <StatCard
            icon={<Activity size={18} />}
            label="Total Runs"
            value={stats.totalRuns}
            accessibleText={`Total Runs (${timeRangeLabel}): ${pluralize(stats.totalRuns, 'run')}`}
            color="text-zinc-900 dark:text-white"
            delay={0}
          />
          <StatCard
            icon={<Bot size={18} />}
            label="Unique Agents"
            value={stats.uniqueAgents}
            accessibleText={`Unique Agents (${timeRangeLabel}): ${pluralize(stats.uniqueAgents, 'agent')}`}
            color="text-zinc-500"
            delay={60}
          />
          <StatCard
            icon={<Users size={18} />}
            label="Fav Provider"
            value={formatProvider(stats.favoriteProvider)}
            accessibleText={`Favorite Provider (${timeRangeLabel}): ${stats.favoriteProvider ? formatProvider(stats.favoriteProvider) : 'None'}`}
            color="text-zinc-500"
            delay={120}
          />
          <StatCard
            icon={<Flame size={18} />}
            label="Day Streak"
            value={stats.currentStreak}
            accessibleText={`Current Day Streak (${timeRangeLabel}): ${pluralize(stats.currentStreak, 'day')}`}
            color="text-zinc-500"
            delay={180}
          />
        </ul>
      </section>

      {/* ── Secondary Insights Row ── */}
      <section aria-label={`Activity insights (${timeRangeLabel})`}>
        <ul className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8 list-none">
          <MiniStatCard
            icon={<Trophy size={14} />}
            label="Best Streak"
            value={`${stats.longestStreak} days`}
            accessibleText={`Best Streak (${timeRangeLabel}): ${pluralize(stats.longestStreak, 'day')}`}
            color="text-zinc-500"
            delay={240}
          />
          <MiniStatCard
            icon={<Target size={14} />}
            label="Avg/Day"
            value={stats.avgRunsPerDay}
            accessibleText={`Average runs per active day (${timeRangeLabel}): ${pluralize(stats.avgRunsPerDay, 'run')}`}
            color="text-zinc-500"
            delay={280}
          />
          <MiniStatCard
            icon={<Calendar size={14} />}
            label="Peak Day"
            value={stats.mostProductiveDay || '—'}
            accessibleText={`Peak Day (${timeRangeLabel}): ${stats.mostProductiveDay || 'None'}`}
            color="text-zinc-500"
            delay={320}
          />
          <MiniStatCard
            icon={<BarChart3 size={14} />}
            label="Categories"
            value={stats.categoryDistribution.length}
            accessibleText={`Categories (${timeRangeLabel}): ${pluralize(stats.categoryDistribution.length, 'category', 'categories')}`}
            color="text-zinc-500"
            delay={360}
          />
        </ul>
      </section>

      {/* ── Activity Heatmap ── */}
      <SectionCard title="Activity" icon={<TrendingUp size={16} />} delay={400}>
        <ActivityHeatmap data={stats.heatmapData} timeRangeLabel={timeRangeLabel} />
      </SectionCard>

      {/* ── Two-column: Top Agents + Provider Donut ── */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 mb-4">
        <div className="lg:col-span-3">
          <SectionCard title="Top Agents" icon={<BarChart3 size={16} />} delay={460}>
            <TopAgentsChart
              agents={stats.topAgents}
              totalRuns={stats.totalRuns}
              timeRangeLabel={timeRangeLabel}
              navigate={navigate}
            />
          </SectionCard>
        </div>
        <div className="lg:col-span-2">
          <SectionCard title="Providers" icon={<Users size={16} />} delay={520}>
            <MetadataCoverage data={stats.providerDistribution} total={stats.totalRuns} />
            <ProviderDonut
              data={stats.providerDistribution}
              total={stats.providerDistribution.reduce((sum, item) => sum + item.count, 0)}
              timeRangeLabel={timeRangeLabel}
            />
          </SectionCard>
        </div>
      </div>

      {/* ── Two-column: Categories + Sparkline ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
        <SectionCard title="Categories" icon={<BarChart3 size={16} />} delay={580}>
          <MetadataCoverage data={stats.categoryDistribution} total={stats.totalRuns} />
          <CategoryBars data={stats.categoryDistribution} timeRangeLabel={timeRangeLabel} />
        </SectionCard>
        <SectionCard title="Last 30 Days" icon={<Activity size={16} />} delay={640}>
          <Sparkline data={stats.dailyRuns} timeRangeLabel={timeRangeLabel} />
        </SectionCard>
      </div>

      {/* ── Recent Activity Timeline ── */}
      <SectionCard title="Recent Activity" icon={<Clock size={16} />} delay={700}>
        <RecentTimeline
          runs={stats.recentRuns}
          timeRangeLabel={timeRangeLabel}
          navigate={navigate}
        />
      </SectionCard>

      {/* ── Spending Breakdown (filtered by time range) ── */}
      {stats.spend && (
        <Suspense fallback={null}>
          <AnalyticsSpendSection
            spend={stats.spend}
            totalRuns={stats.totalRuns}
            timeRange={timeRange}
            timeRangeLabel={timeRangeLabel}
            sessionTotal={totalSpend}
            sessionRunCount={spendRuns.length}
            sessionCostSummary={sessionCostSummary}
            navigate={navigate}
          />
        </Suspense>
      )}

      {/* ── Token Usage & Cost (current session) ── */}
      {spendRuns.length > 0 && (
        <SectionCard title="Token Usage & Cost (This Session)" icon={<Zap size={16} />} delay={760}>
          <TokenUsageSection runs={spendRuns} totalTokens={totalTokens} totalSpend={totalSpend} />
        </SectionCard>
      )}

      {/* ── Export Bar ── */}
      <ExportBar stats={stats} />

      {confirmingClear && (
        <ConfirmDialog
          title="Clear analytics data?"
          description="This removes all stored analytics usage records. Recent run history and agent ratings are not affected."
          confirmLabel="Clear analytics"
          onConfirm={handleConfirmedClear}
          onClose={() => setConfirmingClear(false)}
        />
      )}
    </div>
  )
}

// ═════════════════════════════════════════════════════════════════════════════
// Sub-components
// ═════════════════════════════════════════════════════════════════════════════

function PageHeader({ onClear, hasData, timeRange, setTimeRange }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
      <div className="flex items-center gap-3">
        <div
          aria-hidden="true"
          className="w-10 h-10 bg-zinc-500/10 flex items-center justify-center"
        >
          <BarChart3 size={20} className="text-zinc-900 dark:text-white" />
        </div>
        <div>
          <h1 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary">
            Dashboard
          </h1>
          <p className="text-xs dark:text-text-secondary text-gray-500">
            Your agent usage at a glance
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        {/* Time range pills */}
        <div
          role="group"
          aria-label="Analytics time range"
          className="flex items-center gap-1 p-0.5 bg-gray-100 dark:bg-white/5 border border-gray-200 dark:border-border"
          onKeyDown={(event) => {
            const currentIndex = TIME_RANGES.findIndex((range) => range.value === timeRange)
            let nextIndex = currentIndex
            if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
              nextIndex = (currentIndex + 1) % TIME_RANGES.length
            } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
              nextIndex = (currentIndex - 1 + TIME_RANGES.length) % TIME_RANGES.length
            } else if (event.key === 'Home') {
              nextIndex = 0
            } else if (event.key === 'End') {
              nextIndex = TIME_RANGES.length - 1
            } else {
              return
            }
            event.preventDefault()
            setTimeRange(TIME_RANGES[nextIndex].value)
            event.currentTarget
              .querySelector(`[data-range="${TIME_RANGES[nextIndex].value}"]`)
              ?.focus()
          }}
        >
          {TIME_RANGES.map((range) => {
            const selected = timeRange === range.value
            return (
              <button
                key={range.value}
                type="button"
                data-range={range.value}
                aria-pressed={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => setTimeRange(range.value)}
                className={`px-2.5 py-1 text-[10px] font-semibold transition-colors duration-200
                  ${
                    selected
                      ? 'bg-black text-white dark:bg-white dark:text-black'
                      : 'text-gray-500 dark:text-text-muted hover:text-gray-700 dark:hover:text-text-primary'
                  }`}
              >
                {range.label}
              </button>
            )
          })}
          <span role="status" className="sr-only">
            Showing {getTimeRangeLabel(timeRange)}
          </span>
        </div>
        {hasData && (
          <button
            type="button"
            onClick={onClear}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-500/10 transition-colors"
          >
            <Trash2 size={13} aria-hidden="true" />
            Clear Data
          </button>
        )}
      </div>
    </div>
  )
}

function StatCard({ icon, label, value, accessibleText, color, delay }) {
  return (
    <li
      className="relative p-4 border border-zinc-200 dark:border-border bg-white dark:bg-surface-card transition-colors duration-200 hover:border-zinc-400 dark:hover:border-zinc-400 animate-fade-in"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div aria-hidden="true" className={`mb-2 ${color}`}>
        {icon}
      </div>
      <div
        aria-hidden="true"
        className="font-display text-[17px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary tabular-nums"
      >
        {value}
      </div>
      <div
        aria-hidden="true"
        className="text-[11px] dark:text-text-muted text-gray-400 font-medium mt-0.5"
      >
        {label}
      </div>
      <span className="sr-only">{accessibleText}</span>
    </li>
  )
}

function MiniStatCard({ icon, label, value, accessibleText, color, delay }) {
  return (
    <li
      className="flex items-center gap-3 p-3 border dark:bg-surface-card dark:border-border bg-white border-gray-200 animate-fade-in transition-colors duration-200"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div aria-hidden="true" className={`p-2 bg-zinc-500/10 ${color}`}>
        {icon}
      </div>
      <div className="min-w-0">
        <div
          aria-hidden="true"
          className="text-sm font-bold dark:text-text-primary text-gray-900 tabular-nums truncate"
        >
          {value}
        </div>
        <div
          aria-hidden="true"
          className="text-[10px] dark:text-text-muted text-gray-400 font-medium"
        >
          {label}
        </div>
        <span className="sr-only">{accessibleText}</span>
      </div>
    </li>
  )
}

function SectionCard({ title, icon, delay, children }) {
  return (
    <section
      aria-label={title}
      className=" border p-4 mb-4 dark:bg-surface-card dark:border-border bg-white border-gray-200 animate-fade-in"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-center gap-2 mb-4">
        <span aria-hidden="true" className="text-zinc-600 dark:text-zinc-300">
          {icon}
        </span>
        <h2 className="eyebrow">{title}</h2>
      </div>
      {children}
    </section>
  )
}

// ── Activity Heatmap ────────────────────────────────────────────────────────

function ActivityHeatmap({ data, timeRangeLabel }) {
  // Group by weeks (columns)
  const weeks = useMemo(() => {
    const w = []
    let currentWeek = []
    data.forEach((day, i) => {
      currentWeek.push(day)
      if (currentWeek.length === 7 || i === data.length - 1) {
        w.push(currentWeek)
        currentWeek = []
      }
    })
    return w
  }, [data])

  const summary = useMemo(() => {
    if (data.length === 0) {
      return `No activity heatmap data for the last 12 weeks; selected filter: ${timeRangeLabel}.`
    }
    const startDate = data[0].date
    const endDate = data[data.length - 1].date
    let totalRuns = 0
    let activeDays = 0
    let peakDay = data[0]
    for (const day of data) {
      totalRuns += day.count
      if (day.count > 0) activeDays += 1
      if (day.count > peakDay.count) peakDay = day
    }
    if (totalRuns === 0) {
      return `Activity over the last 12 weeks (${startDate} to ${endDate}); selected filter: ${timeRangeLabel}. 0 runs across 0 active days.`
    }
    return `Activity over the last 12 weeks (${startDate} to ${endDate}); selected filter: ${timeRangeLabel}. ${pluralize(totalRuns, 'run')} across ${pluralize(activeDays, 'active day')}. Peak day: ${peakDay.date} with ${pluralize(peakDay.count, 'run')}.`
  }, [data, timeRangeLabel])

  const dayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
  const [activeDay, setActiveDay] = useState(null)

  return (
    <div>
      <p className="sr-only">{summary}</p>
      <div
        role="group"
        aria-label={`Activity heatmap cells (${timeRangeLabel})`}
        className="flex gap-0.5 overflow-x-auto pb-2"
      >
        {/* Day labels */}
        <div aria-hidden="true" className="flex flex-col gap-0.5 mr-1 shrink-0">
          {dayLabels.map((label, i) => (
            <div
              key={i}
              className="h-[14px] w-4 flex items-center justify-center text-[8px] dark:text-text-muted text-gray-400 font-medium"
            >
              {i % 2 === 1 ? label : ''}
            </div>
          ))}
        </div>
        {/* Week columns */}
        {weeks.map((week, wi) => (
          <div key={wi} className="flex flex-col gap-0.5">
            {week.map((day) => (
              <div
                key={day.date}
                className={`h-[14px] w-[14px] transition-all duration-300 ${getHeatmapIntensity(day.count)}`}
                title={`${day.date}: ${pluralize(day.count, 'run')}`}
                role="img"
                tabIndex={0}
                aria-label={`${day.date}: ${pluralize(day.count, 'run')}`}
                onFocus={() => setActiveDay(day)}
                onClick={() => setActiveDay(day)}
              />
            ))}
            {/* Pad short weeks */}
            {week.length < 7 &&
              Array.from({ length: 7 - week.length }).map((_, i) => (
                <div key={`pad-${i}`} className="h-[14px] w-[14px]" />
              ))}
          </div>
        ))}
      </div>
      <p
        aria-live="polite"
        className="mt-1 min-h-[1rem] text-[11px] dark:text-text-secondary text-gray-600"
      >
        {activeDay ? `${activeDay.date}: ${pluralize(activeDay.count, 'run')}` : ''}
      </p>
      {/* Legend */}
      <div aria-hidden="true" className="flex items-center gap-2 mt-2">
        <span className="text-[10px] dark:text-text-muted text-gray-400">Less</span>
        <div className="flex gap-0.5">
          {[
            'bg-gray-100 dark:bg-white/5',
            'bg-zinc-200 dark:bg-zinc-500/25',
            'bg-zinc-400 dark:bg-zinc-500/50',
            'bg-zinc-600 dark:bg-zinc-400/80',
          ].map((cls, i) => (
            <div key={i} className={`h-[10px] w-[10px] -[2px] ${cls}`} />
          ))}
        </div>
        <span className="text-[10px] dark:text-text-muted text-gray-400">More</span>
      </div>
    </div>
  )
}

// ── Top Agents Bar Chart ────────────────────────────────────────────────────

function TopAgentsChart({ agents, totalRuns, timeRangeLabel, navigate }) {
  if (agents.length === 0) return <EmptyMini text="No agent data yet" />

  const maxCount = agents[0]?.count || 1

  return (
    <div>
      <p className="sr-only">
        Top {pluralize(agents.length, 'agent')} for {timeRangeLabel}
        {totalRuns > 0 ? ` out of ${pluralize(totalRuns, 'total run')}` : ''}. Leading agent:{' '}
        {agents[0].agentName} with {pluralize(agents[0].count, 'run')}.
      </p>
      <ul aria-label={`Top agents (${timeRangeLabel})`} className="space-y-2.5 list-none">
        {agents.map((agent, i) => {
          const pct = Math.max(5, (agent.count / maxCount) * 100)
          const sharePct = totalRuns > 0 ? Math.round((agent.count / totalRuns) * 100) : null
          return (
            <li key={agent.agentId}>
              <button
                type="button"
                className="w-full text-left group cursor-pointer"
                onClick={() => navigate(`/agent/${agent.agentId}`)}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-medium dark:text-text-primary text-gray-700 truncate max-w-[200px] group-hover:text-black dark:group-hover:text-white transition-colors">
                    {agent.agentName}
                  </span>
                  <span
                    aria-hidden="true"
                    className="text-[11px] font-bold tabular-nums dark:text-text-muted text-gray-400"
                  >
                    {agent.count}
                  </span>
                  <span className="sr-only">
                    {`, ${pluralize(agent.count, 'run')}`}
                    {sharePct !== null ? ` (${sharePct}% of total runs)` : ''}, view agent details
                  </span>
                </div>
                <div aria-hidden="true" className="h-2 bg-gray-100 dark:bg-white/5 overflow-hidden">
                  <div
                    className="h-full bg-zinc-400 group-hover:bg-zinc-300 transition-[width,background-color] duration-700 ease-out"
                    style={{
                      width: `${pct}%`,
                      animationDelay: `${i * 80}ms`,
                    }}
                  />
                </div>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// ── Provider Donut (SVG) ────────────────────────────────────────────────────

function MetadataCoverage({ data, total }) {
  const known = data.reduce((sum, item) => sum + item.count, 0)
  return (
    <p className="text-xs text-gray-600 dark:text-text-secondary mb-3">
      Known for {known} of {total} runs · {total - known} unknown. Percentages show known runs.
    </p>
  )
}

function ProviderDonut({ data, total, timeRangeLabel }) {
  if (data.length === 0) return <EmptyMini text="No provider data" />

  const size = 140
  const strokeWidth = 22
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius

  let cumulativeOffset = 0
  const segments = data.map((item) => {
    const pct = item.count / total
    const dash = pct * circumference
    const offset = cumulativeOffset
    cumulativeOffset += dash
    const providerInfo = PROVIDER_COLORS[item.name] || PROVIDER_COLORS.unknown
    return { ...item, dash, offset, color: providerInfo.color, label: formatProvider(item.name) }
  })

  const breakdownSummary = segments
    .map((seg) => `${seg.label}: ${pluralize(seg.count, 'run')} (${seg.pct}%)`)
    .join('; ')

  return (
    <figure className="flex flex-col items-center gap-3">
      <figcaption className="sr-only">
        Provider breakdown for {timeRangeLabel}, {pluralize(total, 'run')} total: {breakdownSummary}
        .
      </figcaption>
      <div className="relative" aria-hidden="true">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          {/* Background ring */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-gray-100 dark:text-white/5"
          />
          {/* Segments */}
          {segments.map((seg, i) => (
            <circle
              key={seg.name}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={strokeWidth}
              strokeDasharray={`${seg.dash} ${circumference - seg.dash}`}
              strokeDashoffset={-seg.offset}
              strokeLinecap="round"
              className="transition-all duration-700 ease-out"
              style={{ animationDelay: `${i * 100}ms` }}
            />
          ))}
        </svg>
        {/* Center text */}
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-[17px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary tabular-nums">
            {total}
          </span>
          <span className="text-[9px] dark:text-text-muted text-gray-400 font-medium">
            KNOWN RUNS
          </span>
        </div>
      </div>
      {/* Legend */}
      <div aria-hidden="true" className="flex flex-wrap justify-center gap-x-3 gap-y-1">
        {segments.map((seg) => (
          <div key={seg.name} className="flex items-center gap-1.5">
            <div className="w-2 h-2 " style={{ backgroundColor: seg.color }} />
            <span className="text-[10px] font-medium dark:text-text-secondary text-gray-500">
              {seg.label} ({seg.pct}%)
            </span>
          </div>
        ))}
      </div>
    </figure>
  )
}

// ── Category Breakdown Bars ─────────────────────────────────────────────────

function CategoryBars({ data, timeRangeLabel }) {
  if (data.length === 0) return <EmptyMini text="No category data" />

  const maxCount = data[0]?.count || 1

  return (
    <div>
      <p className="sr-only">
        Category breakdown for {timeRangeLabel} across{' '}
        {pluralize(data.length, 'category', 'categories')}.
      </p>
      <div
        role="region"
        aria-label={`Category breakdown for ${timeRangeLabel}, scrollable`}
        tabIndex={0}
        className="max-h-64 overflow-y-auto pr-1 custom-scrollbar"
      >
        <ul className="space-y-2.5 list-none">
          {data.map((cat, i) => {
            const pct = Math.max(5, (cat.count / maxCount) * 100)
            const gradient = CATEGORY_COLORS[cat.name] || DEFAULT_CATEGORY_COLOR
            return (
              <li key={cat.name}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-medium dark:text-text-primary text-gray-700">
                    {cat.name}
                  </span>
                  <span>
                    <span className="text-[10px] font-bold tabular-nums dark:text-text-muted text-gray-400">
                      {cat.count} ({cat.pct}%)
                    </span>
                    <span className="sr-only"> runs</span>
                  </span>
                </div>
                <div aria-hidden="true" className="h-2 bg-gray-100 dark:bg-white/5 overflow-hidden">
                  <div
                    className={`h-full ${gradient} transition-[width,background-color] duration-700 ease-out`}
                    style={{ width: `${pct}%`, animationDelay: `${i * 60}ms` }}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

// ── Sparkline (last 30 days) ────────────────────────────────────────────────

function Sparkline({ data, timeRangeLabel }) {
  const gradientId = useId()

  const summary = useMemo(() => {
    if (!data || data.length < 2) return ''
    const startDay = data[0]
    const latestDay = data[data.length - 1]
    let totalRuns = 0
    let activeDays = 0
    let peakDay = startDay
    for (const day of data) {
      totalRuns += day.count
      if (day.count > 0) activeDays += 1
      if (day.count > peakDay.count) peakDay = day
    }
    if (totalRuns === 0) {
      return `Daily runs over the last 30 days (${startDay.date} to ${latestDay.date}); selected filter: ${timeRangeLabel}. 0 total runs.`
    }
    return `Daily runs over the last 30 days (${startDay.date} to ${latestDay.date}); selected filter: ${timeRangeLabel}. ${pluralize(totalRuns, 'run')} across ${pluralize(activeDays, 'active day')}. Peak: ${pluralize(peakDay.count, 'run')} on ${peakDay.date}. Start (${startDay.date}): ${pluralize(startDay.count, 'run')}. Latest (${latestDay.date}): ${pluralize(latestDay.count, 'run')}.`
  }, [data, timeRangeLabel])

  if (!data || data.length < 2) return <EmptyMini text="Not enough data" />

  const maxCount = Math.max(...data.map((d) => d.count), 1)
  const width = 400
  const height = 100
  const padding = 4

  const points = data.map((d, i) => {
    const x = padding + (i / (data.length - 1)) * (width - padding * 2)
    const y = height - padding - (d.count / maxCount) * (height - padding * 2)
    return { x, y, ...d }
  })

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
  const areaPath = `${linePath} L ${points[points.length - 1].x} ${height} L ${points[0].x} ${height} Z`

  return (
    <figure>
      <figcaption className="sr-only">{summary}</figcaption>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-28 text-black dark:text-white"
        preserveAspectRatio="none"
      >
        {/* Gradient fill */}
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.3" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* Area */}
        <path d={areaPath} fill={`url(#${gradientId})`} />
        {/* Line */}
        <path
          d={linePath}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Dots for days with runs */}
        {points
          .filter((p) => p.count > 0)
          .map((p, i) => (
            <circle
              key={i}
              cx={p.x}
              cy={p.y}
              r="3"
              fill="currentColor"
              className="transition-all duration-300"
            >
              <title>{`${p.date}: ${pluralize(p.count, 'run')}`}</title>
            </circle>
          ))}
      </svg>
      {/* X-axis labels */}
      <div aria-hidden="true" className="flex justify-between mt-1">
        <span className="text-[9px] dark:text-text-muted text-gray-400">30 days ago</span>
        <span className="text-[9px] dark:text-text-muted text-gray-400">Today</span>
      </div>
    </figure>
  )
}

// ── Recent Activity Timeline ────────────────────────────────────────────────

function RecentTimeline({ runs, timeRangeLabel, navigate }) {
  if (!runs || runs.length === 0) return <EmptyMini text="No recent activity" />

  return (
    <ol aria-label={`Recent activity (${timeRangeLabel})`} className="space-y-1 list-none">
      {runs.map((run, i) => {
        const time = new Date(run.timestamp)
        const timeStr = time.toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
        const providerInfo = PROVIDER_COLORS[run.provider] || PROVIDER_COLORS.unknown
        const durationStr = run.duration ? `${(run.duration / 1000).toFixed(1)}s` : null
        const agentId = run.id?.split('_')[0]

        const rowContent = (
          <>
            {/* Timeline dot */}
            <div aria-hidden="true" className="relative flex-shrink-0">
              <div
                className="w-2.5 h-2.5 ring-2 ring-white dark:ring-surface"
                style={{ backgroundColor: providerInfo.color }}
              />
              {i < runs.length - 1 && (
                <div className="absolute top-3 left-1/2 -translate-x-1/2 w-px h-6 bg-gray-200 dark:bg-white/10" />
              )}
            </div>

            {/* Content */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold dark:text-text-primary text-gray-800 truncate group-hover:text-black dark:group-hover:text-white transition-colors">
                  {run.agentName || 'Unknown Agent'}
                </span>
                {run.category && (
                  <span className="text-[9px] font-medium px-1.5 py-0.5 bg-gray-100 dark:bg-white/5 text-gray-500 dark:text-text-muted shrink-0">
                    {run.category}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                <span className="text-[10px] font-medium" style={{ color: providerInfo.color }}>
                  {formatProvider(run.provider || 'unknown')}
                </span>
                <span className="text-[10px] text-gray-600 dark:text-text-secondary">
                  {run.origin === 'history-import'
                    ? 'Imported from history'
                    : run.origin === 'recorded'
                      ? 'Recorded by analytics'
                      : 'Origin unknown'}
                </span>
                {run.model && (
                  <>
                    <span
                      aria-hidden="true"
                      className="text-[10px] dark:text-text-muted text-gray-300"
                    >
                      ·
                    </span>
                    <span className="text-[10px] dark:text-text-muted text-gray-400 truncate max-w-[120px]">
                      {run.model}
                    </span>
                  </>
                )}
                {durationStr && (
                  <>
                    <span
                      aria-hidden="true"
                      className="text-[10px] dark:text-text-muted text-gray-300"
                    >
                      ·
                    </span>
                    <span className="text-[10px] dark:text-text-muted text-gray-400 flex items-center gap-0.5">
                      <Clock size={8} aria-hidden="true" />
                      {durationStr}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Time */}
            <span className="text-[10px] dark:text-text-muted text-gray-400 tabular-nums shrink-0">
              {timeStr}
            </span>
          </>
        )

        return (
          <li
            key={run.id || i}
            className="animate-fade-in"
            style={{ animationDelay: `${i * 40}ms` }}
          >
            {agentId ? (
              <button
                type="button"
                className="w-full text-left flex items-center gap-3 px-3 py-2.5 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors cursor-pointer group"
                onClick={() => navigate(`/agent/${agentId}`)}
              >
                {rowContent}
              </button>
            ) : (
              <div className="flex items-center gap-3 px-3 py-2.5">{rowContent}</div>
            )}
          </li>
        )
      })}
    </ol>
  )
}

// ── Token Usage & Cost Section ──────────────────────────────────────────────

function TokenUsageSection({ runs, totalTokens, totalSpend }) {
  const recentRuns = runs.slice(0, 10)
  const estimateNote = describeEstimatedRuns(runs)

  return (
    <div>
      <ul
        aria-label="Session token and cost summary"
        className="grid grid-cols-2 gap-3 mb-4 list-none"
      >
        <li className="p-3 dark:bg-surface-input bg-gray-50 border dark:border-border border-gray-200">
          <div
            aria-hidden="true"
            className="font-display text-[17px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary tabular-nums"
          >
            {totalTokens.toLocaleString()}
          </div>
          <div
            aria-hidden="true"
            className="text-[10px] dark:text-text-muted text-gray-400 font-medium"
          >
            Total tokens (session)
          </div>
          <span className="sr-only">
            Total tokens (this session): {totalTokens.toLocaleString()}{' '}
            {totalTokens === 1 ? 'token' : 'tokens'}
          </span>
        </li>
        <li className="p-3 dark:bg-surface-input bg-gray-50 border dark:border-border border-gray-200">
          <div
            aria-hidden="true"
            className="font-display text-[17px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary tabular-nums"
          >
            {formatCost(totalSpend)}
          </div>
          <div
            aria-hidden="true"
            className="text-[10px] dark:text-text-muted text-gray-400 font-medium"
          >
            Estimated cost (session)
          </div>
          <span className="sr-only">Estimated cost (this session): {formatCost(totalSpend)}</span>
        </li>
      </ul>
      {estimateNote && (
        <p className="-mt-2 mb-4 text-[10px] dark:text-text-muted text-gray-500">{estimateNote}</p>
      )}

      <div className="text-[11px] font-medium dark:text-text-muted text-gray-400 mb-2">
        Recent runs
      </div>
      <div
        role="region"
        aria-label="Recent session runs, scrollable"
        tabIndex={0}
        className="max-h-64 overflow-y-auto pr-1 custom-scrollbar"
      >
        <ul className="space-y-1.5 list-none">
          {recentRuns.map((run, i) => {
            const inputCount = run.inputTokens || 0
            const outputCount = run.outputTokens || 0
            const costStr = formatCost(run.totalCost)
            const modelName = run.model || 'Unknown model'
            const reported = run.usageSource === 'reported'

            return (
              <li
                key={`${run.timestamp}-${i}`}
                className="flex items-center justify-between h-8 px-3 dark:bg-surface-input bg-gray-50 border dark:border-border border-gray-200"
              >
                <div aria-hidden="true" className="min-w-0">
                  <div className="text-xs font-medium dark:text-text-primary text-gray-800 truncate max-w-[160px]">
                    {modelName}
                  </div>
                  <div className="text-[10px] dark:text-text-muted text-gray-400">
                    {inputCount.toLocaleString()} in · {outputCount.toLocaleString()} out
                    <span>{reported ? ' · reported' : ' · estimated'}</span>
                  </div>
                </div>
                <div
                  aria-hidden="true"
                  className="text-xs font-semibold dark:text-text-primary text-gray-900 tabular-nums shrink-0"
                >
                  {costStr}
                </div>
                <span className="sr-only">
                  {`${modelName}: ${inputCount.toLocaleString()} input tokens, ${outputCount.toLocaleString()} output tokens (${reported ? 'reported by the provider' : 'estimated'}), estimated cost ${costStr}`}
                </span>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

// ── Export Bar ───────────────────────────────────────────────────────────────

function ExportBar({ stats }) {
  const handleExport = () => {
    const data = {
      exportedAt: new Date().toISOString(),
      summary: {
        totalRuns: stats.totalRuns,
        uniqueAgents: stats.uniqueAgents,
        favoriteProvider: stats.favoriteProvider,
        currentStreak: stats.currentStreak,
        longestStreak: stats.longestStreak,
        avgRunsPerDay: stats.avgRunsPerDay,
        mostProductiveDay: stats.mostProductiveDay,
      },
      topAgents: stats.topAgents,
      providerDistribution: stats.providerDistribution,
      categoryDistribution: stats.categoryDistribution,
      metadataCoverage: stats.metadataCoverage,
      provenance: stats.provenance,
      recentRuns: stats.recentRuns,
      dailyRuns: stats.dailyRuns,
      ...(stats.spend ? { spend: stats.spend } : {}),
    }

    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `dashboard-export-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex justify-center mb-8 animate-fade-in" style={{ animationDelay: '760ms' }}>
      <button
        type="button"
        onClick={handleExport}
        className="flex items-center gap-2 h-8 px-3 text-xs font-semibold dark:text-text-secondary text-gray-500 border dark:border-border border-gray-200 hover:border-zinc-400 dark:hover:border-zinc-400 hover:text-black dark:hover:text-white transition-all duration-200 active:scale-[0.97]"
      >
        <Download size={14} aria-hidden="true" />
        Export Dashboard Data
      </button>
    </div>
  )
}

// ── Tiny empty state ────────────────────────────────────────────────────────

function EmptyMini({ text }) {
  return <div className="py-6 text-center text-xs dark:text-text-muted text-gray-400">{text}</div>
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function formatProvider(p) {
  const labels = {
    openai: 'OpenAI',
    anthropic: 'Anthropic',
    gemini: 'Gemini',
    openrouter: 'OpenRouter',
    unknown: 'Unknown',
  }
  return Object.hasOwn(labels, p) ? labels[p] : typeof p === 'string' && p.trim() ? p : '—'
}
