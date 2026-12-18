/**
 * Canonical size summary for a collection.
 *
 * A collection stores agent ids in `agentIds`. `storedCount` is the collection's
 * canonical size: it is the number checked against MAX_AGENTS_PER_COLLECTION
 * when adding or moving an agent. A stored id that no longer resolves to a
 * loaded agent stays stored, occupies capacity, and is reported as unavailable.
 *
 * @param {{ agentIds?: string[] } | null | undefined} collection
 * @param {Array<{ id?: string }> | Map<string, object>} [agents]
 */
export function getCollectionSize(collection, agents = []) {
  const storedIds = Array.isArray(collection?.agentIds) ? collection.agentIds : []
  const agentById =
    agents instanceof Map
      ? agents
      : new Map(
          (Array.isArray(agents) ? agents : [])
            .filter((agent) => agent && typeof agent.id === 'string' && agent.id)
            .map((agent) => [agent.id, agent])
        )

  const runnableAgents = []
  const unavailableIds = []

  for (const agentId of storedIds) {
    const agent = agentById.get(agentId)
    if (agent) {
      runnableAgents.push(agent)
    } else {
      unavailableIds.push(agentId)
    }
  }

  return {
    storedCount: storedIds.length,
    runnableCount: runnableAgents.length,
    unavailableCount: unavailableIds.length,
    runnableAgents,
    unavailableIds,
  }
}
