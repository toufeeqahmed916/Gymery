import type { Json, PlanBlock } from '@/types/database'

/** Workout days / diet meals stored as jsonb [{title, items[]}]; tolerant of bad data. */
export function readBlocks(json: Json | undefined): PlanBlock[] {
  if (!Array.isArray(json)) return []
  return json.flatMap((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return []
    const b = raw as { title?: unknown; items?: unknown }
    return [
      {
        title: typeof b.title === 'string' ? b.title : '',
        items: Array.isArray(b.items)
          ? b.items.filter((i): i is string => typeof i === 'string')
          : [],
      },
    ]
  })
}
