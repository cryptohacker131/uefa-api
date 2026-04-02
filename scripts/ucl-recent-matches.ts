/**
 * Prints recent UEFA Champions League matches using the public match API.
 *
 * Requires `npm run build` once so `dist/` exists (the package resolves types from `dist/` for this script).
 *
 * Usage:
 *   npm run ucl:recent
 *   npm run ucl:recent -- --season 2025 --limit 20
 *   npm run ucl:recent -- --json
 */

import type { Match } from '../dist/index'

/** UEFA Champions League competition id (see docs/competitions.txt). */
const UCL_COMPETITION_ID = 1

/** Season start year for the current UCL campaign (July–June). */
function defaultSeasonYear(): number {
  const d = new Date()
  return d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1
}

function parseArgs(argv: string[]) {
  let seasonYear = defaultSeasonYear()
  let limit = 15
  let json = false

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--json' || a === '-j') {
      json = true
    } else if (a === '--season' || a === '-s') {
      const v = argv[++i]
      if (!v) throw new Error('--season requires a year')
      seasonYear = Number.parseInt(v, 10)
      if (Number.isNaN(seasonYear)) throw new Error(`Invalid season year: ${v}`)
    } else if (a === '--limit' || a === '-n') {
      const v = argv[++i]
      if (!v) throw new Error('--limit requires a number')
      limit = Number.parseInt(v, 10)
      if (Number.isNaN(limit) || limit < 1)
        throw new Error(`Invalid limit: ${v}`)
    } else if (a === '--help' || a === '-h') {
      console.log(`Usage: ucl-recent-matches [options]

Options:
  -s, --season <year>   UEFA season start year (default: ${defaultSeasonYear()})
  -n, --limit <n>       Max matches to fetch (default: 15)
  -j, --json            Print raw JSON
  -h, --help            Show this help`)
      process.exit(0)
    }
  }

  return { seasonYear, limit, json }
}

function teamLabel(m: Match, side: 'homeTeam' | 'awayTeam'): string {
  const t = m[side]
  const en = t.translations.displayName?.EN
  return en || t.internationalName
}

function scoreLine(m: Match): string {
  const s = m.score?.regular
  if (!s) return '—'
  return `${s.home}–${s.away}`
}

function formatRow(m: Match): string {
  const kick = m.kickOffTime.dateTime ?? m.kickOffTime.date
  const round = m.round.metaData?.name ?? m.round.mode
  const group = m.group?.metaData?.groupName
  const phase = [round, group].filter(Boolean).join(' · ')
  return [
    kick,
    `${teamLabel(m, 'homeTeam')} ${scoreLine(m)} ${teamLabel(m, 'awayTeam')}`,
    m.status,
    phase
  ].join(' | ')
}

async function main() {
  const { seasonYear, limit, json } = parseArgs(process.argv.slice(2))

  let getMatches: typeof import('../dist/index.modern.js').getMatches
  let SortOrder: typeof import('../dist/index.modern.js').SortOrder
  try {
    const mod = await import('../dist/index.modern.js')
    getMatches = mod.getMatches
    SortOrder = mod.SortOrder
  } catch {
    console.error(
      'Could not load dist/index.modern.js. Build the package first: npm run build'
    )
    process.exit(1)
  }

  const matches = await getMatches(
    { competitionId: UCL_COMPETITION_ID, seasonYear },
    SortOrder.DESCENDING,
    limit,
    0
  )

  if (json) {
    console.log(JSON.stringify(matches, null, 2))
    return
  }

  console.log(
    `UEFA Champions League — season ${seasonYear}/${seasonYear + 1} (most recent first, ${matches.length} matches)\n`
  )
  for (const m of matches) {
    console.log(formatRow(m))
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
