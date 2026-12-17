import { forwardRef } from 'react'
import { SlidersHorizontal } from 'lucide-react'

const RecommendationWizardEntry = forwardRef(function RecommendationWizardEntry(
  { onOpen, disabled = false, loading = false },
  ref
) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={(event) => {
        event.preventDefault()
        onOpen?.(event)
      }}
      disabled={disabled || loading}
      className="btn-primary"
      aria-label="Open smart agent recommendation wizard"
    >
      <SlidersHorizontal size={16} aria-hidden="true" />
      {loading ? 'Loading agents…' : 'Find my agent'}
    </button>
  )
})

export default RecommendationWizardEntry
