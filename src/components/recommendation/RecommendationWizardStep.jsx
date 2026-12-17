import { useEffect, useId, useState } from 'react'
import { Check } from 'lucide-react'
import {
  GOAL_OPTIONS,
  EXPERIENCE_OPTIONS,
  PROVIDER_OPTIONS,
  BUDGET_OPTIONS,
  EXTRA_PREFERENCE_OPTIONS,
} from '../../lib/agentRecommendation/constants.js'

function OptionButton({ option, selected, onClick, errorId }) {
  const Icon = option.icon
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-describedby={errorId}
      className={`min-h-11 border p-4 text-left transition-colors duration-200 ${selected ? 'border-zinc-900 bg-zinc-900/5 text-zinc-900 dark:border-white dark:bg-white/10 dark:text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-zinc-400/60 dark:bg-surface-card dark:border-border dark:text-text-secondary dark:hover:border-zinc-400'}`}
    >
      <span className="flex items-start gap-3">
        {Icon && <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-gray-900 dark:text-text-primary">
            {option.label}
          </span>
          {option.description && (
            <span className="mt-1 block text-xs leading-relaxed text-gray-500 dark:text-text-secondary">
              {option.description}
            </span>
          )}
        </span>
        {selected && (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold">
            <Check size={13} aria-hidden="true" />
            Selected
          </span>
        )}
      </span>
    </button>
  )
}

export default function RecommendationWizardStep({
  stepIndex,
  preferences,
  errors,
  setPreference,
  toggleExtraPreference,
}) {
  const errorId = useId()
  const [selectionAnnouncement, setSelectionAnnouncement] = useState('')

  useEffect(() => {
    setSelectionAnnouncement('')
  }, [stepIndex])

  const selectOption = (field, option) => {
    setPreference(field, option.id)
    setSelectionAnnouncement(`Selected ${option.label}.`)
  }

  if (stepIndex === 0)
    return (
      <StepShell
        step="Step 1 of 5"
        title="What do you want help with today?"
        error={errors.primaryGoal}
        errorId={errorId}
        selectionAnnouncement={selectionAnnouncement}
      >
        <div
          role="group"
          aria-labelledby="recommendation-wizard-step-title"
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          {GOAL_OPTIONS.map((option) => (
            <OptionButton
              key={option.id}
              option={option}
              selected={preferences.primaryGoal === option.id}
              onClick={() => selectOption('primaryGoal', option)}
              errorId={errors.primaryGoal ? errorId : undefined}
            />
          ))}
        </div>
      </StepShell>
    )
  if (stepIndex === 1)
    return (
      <StepShell
        step="Step 2 of 5"
        title="How much guidance do you want?"
        error={errors.experienceLevel}
        errorId={errorId}
        selectionAnnouncement={selectionAnnouncement}
      >
        <div
          role="group"
          aria-labelledby="recommendation-wizard-step-title"
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          {EXPERIENCE_OPTIONS.map((option) => (
            <OptionButton
              key={option.id}
              option={option}
              selected={preferences.experienceLevel === option.id}
              onClick={() => selectOption('experienceLevel', option)}
              errorId={errors.experienceLevel ? errorId : undefined}
            />
          ))}
        </div>
      </StepShell>
    )
  if (stepIndex === 2)
    return (
      <StepShell
        step="Step 3 of 5"
        title="Do you prefer a specific AI provider?"
        helper="This helps prioritize compatible agents. It won't exclude others."
        selectionAnnouncement={selectionAnnouncement}
      >
        <div
          role="group"
          aria-labelledby="recommendation-wizard-step-title"
          className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3"
        >
          {PROVIDER_OPTIONS.map((option) => (
            <OptionButton
              key={option.id}
              option={option}
              selected={preferences.providerPreference === option.id}
              onClick={() => selectOption('providerPreference', option)}
            />
          ))}
        </div>
      </StepShell>
    )
  if (stepIndex === 3)
    return (
      <StepShell
        step="Step 4 of 5"
        title="What's most important to you?"
        helper="This guides ranking only; it does not use pricing or cost data."
        selectionAnnouncement={selectionAnnouncement}
      >
        <div
          role="group"
          aria-labelledby="recommendation-wizard-step-title"
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          {BUDGET_OPTIONS.map((option) => (
            <OptionButton
              key={option.id}
              option={option}
              selected={preferences.budgetPreference === option.id}
              onClick={() => selectOption('budgetPreference', option)}
            />
          ))}
        </div>
      </StepShell>
    )
  return (
    <StepShell
      step="Step 5 of 5"
      title="Any extra preferences?"
      helper="Optional: choose any that apply and add a short goal."
      selectionAnnouncement={selectionAnnouncement}
    >
      <div
        role="group"
        aria-labelledby="recommendation-wizard-step-title"
        className="flex flex-wrap gap-2"
      >
        {EXTRA_PREFERENCE_OPTIONS.map((option) => {
          const isSelected = preferences.extraPreferences.includes(option.id)
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => {
                toggleExtraPreference(option.id)
                setSelectionAnnouncement(
                  `${option.label} ${isSelected ? 'deselected' : 'selected'}.`
                )
              }}
              className={` border px-3 py-2 text-xs font-semibold transition-colors ${isSelected ? 'border-zinc-900 bg-zinc-900/5 text-zinc-900 dark:border-white dark:bg-white/10 dark:text-white' : 'border-gray-200 bg-white text-gray-600 hover:border-zinc-400 dark:bg-surface-card dark:border-border dark:text-text-secondary dark:hover:border-zinc-400'}`}
            >
              {option.label}
            </button>
          )
        })}
      </div>
      <label className="block mt-4">
        <span className="text-xs font-semibold text-gray-700 dark:text-text-primary">
          Describe your goal (optional)
        </span>
        <textarea
          value={preferences.freeTextGoal}
          maxLength={220}
          onChange={(e) => setPreference('freeTextGoal', e.target.value)}
          rows={3}
          className="mt-2 w-full border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-500/30 dark:bg-surface-input dark:border-border dark:text-text-primary"
          placeholder="Example: I need to optimize a SQL query and explain indexes."
        />
      </label>
      <p className="mt-1 text-[11px] text-gray-400 dark:text-text-muted">
        {preferences.freeTextGoal.length}/220 characters
      </p>
    </StepShell>
  )
}

function StepShell({ step, title, helper, error, errorId, selectionAnnouncement, children }) {
  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          {step}
        </p>
        <h2
          id="recommendation-wizard-step-title"
          className="mt-1 text-lg font-bold text-gray-900 dark:text-text-primary"
        >
          {title}
        </h2>
        {helper && <p className="mt-1 text-xs text-gray-500 dark:text-text-secondary">{helper}</p>}
        {error && (
          <p id={errorId} className="mt-2 text-xs font-medium text-zinc-500" role="alert">
            {error}
          </p>
        )}
      </div>
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {selectionAnnouncement}
      </p>
      {children}
    </div>
  )
}
