export default function BattleUnavailable({ onNewBattle }) {
  return (
    <div className="min-h-screen transition-colors duration-300 dark:bg-surface bg-gray-50 dark:text-text-primary text-gray-900 battle-page-transition">
      <main className="pt-14 max-w-xl mx-auto px-4 py-8 text-center battle-fade-in">
        <h1 className="text-3xl font-extrabold tracking-wider mb-4">
          This battle is no longer available
        </h1>
        <p className="text-sm dark:text-text-secondary text-gray-700 mb-8">
          Battles are saved only in the browser that ran them, and only the 5 most recent are kept.
          This one may have been replaced, cleared, or run in another browser or on another device.
        </p>
        <button
          type="button"
          onClick={onNewBattle}
          className="px-4 py-3 text-sm font-semibold border dark:border-border border-gray-300 dark:bg-surface-card bg-white hover:border-gray-400 transition-colors battle-btn-secondary"
        >
          Start a new battle
        </button>
      </main>
    </div>
  )
}
