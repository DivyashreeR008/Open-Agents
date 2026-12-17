import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { CATEGORIES } from '../../agents/categories'
import { catalogueUrl, countBy } from '../../lib/agentSearch'

const PHOTOS = import.meta.glob('../../assets/photos/category-*.webp', {
  eager: true,
  import: 'default',
  query: '?url',
})

const photoFor = (name) =>
  PHOTOS[`../../assets/photos/category-${name.toLowerCase().replace(/\s+/g, '-')}.webp`]

const tile =
  'group relative flex h-28 flex-col justify-end overflow-hidden p-3 text-white focus-visible:z-10 sm:h-36 sm:p-4'

/**
 * Every category as an equal tile. The order never changes and the count holds
 * its space while agents load, so nothing moves under the pointer. A category
 * without a photo still gets a solid tile.
 */
export default function CategoryDirectory({ agents }) {
  const counts = useMemo(() => countBy(agents, (agent) => agent.category), [agents])
  const loaded = Object.keys(counts)
  const names = [...(loaded.length > 0 ? loaded : CATEGORIES)].sort((a, b) => a.localeCompare(b))

  return (
    <ul className="grid grid-cols-2 gap-1.5 md:grid-cols-3 xl:grid-cols-4">
      {names.map((name) => {
        const count = counts[name]
        const photo = photoFor(name)
        return (
          <li key={name}>
            <Link
              to={catalogueUrl({ category: name })}
              aria-label={
                count == null ? name : `${name}, ${count} ${count === 1 ? 'agent' : 'agents'}`
              }
              className={`${tile} bg-surface-card`}
            >
              {photo && (
                <img
                  src={photo}
                  alt=""
                  width="560"
                  height="340"
                  loading="lazy"
                  decoding="async"
                  className="category-photo absolute inset-0 h-full w-full object-cover"
                />
              )}
              <span
                aria-hidden="true"
                className="absolute inset-0 bg-linear-to-t from-black/95 via-black/50 to-black/10"
              />
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-1 origin-left scale-x-0 bg-accent transition-transform duration-200 group-hover:scale-x-100 group-focus-visible:scale-x-100"
              />
              <span className="relative flex items-end justify-between gap-2">
                <span className="font-display text-[15px] font-semibold leading-tight tracking-[-0.01em] sm:text-lg">
                  {name}
                </span>
                <span
                  className={`text-[13px] font-medium leading-tight tabular-nums sm:leading-snug ${count == null ? 'invisible' : ''}`}
                >
                  {count ?? '00'}
                </span>
              </span>
            </Link>
          </li>
        )
      })}
      {/* Two cells wide, which closes the last row of the grid at 2, 3 and 4 columns. */}
      <li className="col-span-2">
        <Link to="/agents" className={`${tile} bg-accent hover:bg-accent-hover`}>
          <span className="flex items-end justify-between gap-2 font-display text-lg font-semibold leading-tight tracking-[-0.01em]">
            Browse all agents
            <ArrowRight size={20} aria-hidden="true" className="shrink-0" />
          </span>
        </Link>
      </li>
    </ul>
  )
}
