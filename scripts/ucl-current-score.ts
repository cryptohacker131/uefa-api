/**
 * Prints in-play UEFA Champions League matches (status CURRENT from the livescore feed)
 * with scores. The livescore endpoint does not include competition metadata, so we resolve
 * full match records and keep only competition id 1 (UCL).
 *
 * Half-time is considered "over" once `phase` is past the break: second half, extra time,
 * or penalties — not during `FIRST_HALF` or `HALF_TIME_BREAK`.
 *
 * Requires `npm run build` so `dist/` exists.
 *
 * Usage:
 *   npm run ucl:current
 *   npm run ucl:current -- --include-live
 *   npm run ucl:current -- --only-after-halftime
 *   npm run ucl:current -- --json
 */

import type { Livescore, Match, MatchPhase } from '../dist/index'

const UCL_COMPETITION_ID = '1'

/** True when the match is past the half-time interval (second half or later). */
function isHalfTimeOver(phase: MatchPhase | undefined): boolean {
  if (phase === undefined) {
    return false
  }
  switch (phase) {
    case 'FIRST_HALF':
    case 'HALF_TIME_BREAK':
      return false
    case 'SECOND_HALF':
    case 'EXTRA_TIME_FIRST_HALF':
    case 'EXTRA_TIME_SECOND_HALF':
    case 'PENALTY':
      return true
    default:
      return false
  }
}

function parseArgs(argv: string[]) {
  let json = false
  let includeLive = false
  let onlyAfterHalftime = false

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--json' || a === '-j') {
      json = true
    } else if (a === '--include-live') {
      includeLive = true
    } else if (a === '--only-after-halftime') {
      onlyAfterHalftime = true
    } else if (a === '--help' || a === '-h') {
      console.log(`Usage: ucl-current-score [options]

Options:
  --include-live           Also include status LIVE (in addition to CURRENT)
  --only-after-halftime    Only UCL matches whose phase is past half-time (e.g. 2nd half)
  -j, --json               Print raw JSON (includes halfTimeOver + phase on each row)
  -h, --help               Show this help`)
      process.exit(0)
    }
  }

  return { json, includeLive, onlyAfterHalftime }
}

function allowedStatuses(includeLive: boolean): Livescore['status'][] {
  const s: Livescore['status'][] = ['CURRENT']
  if (includeLive) {
    s.push('LIVE')
  }
  return s
}

function teamLabel(m: Match, side: 'homeTeam' | 'awayTeam'): string {
  const t = m[side]
  const en = t.translations.displayName?.EN
  return en || t.internationalName
}

function formatRow(ls: Livescore, m: Match): string {
  const home = teamLabel(m, 'homeTeam')
  const away = teamLabel(m, 'awayTeam')
  const reg = ls.score?.regular ?? m.score?.regular
  const scoreStr = reg ? `${reg.home}–${reg.away}` : '—'
  const min =
    ls.minute?.normal !== undefined
      ? `${ls.minute.normal}${ls.minute.injury ? `+${ls.minute.injury}` : ''}'`
      : ''
  const phase = ls.translations?.phaseName?.EN ?? ls.phase ?? ''
  const ht = isHalfTimeOver(ls.phase)
    ? 'half-time over: yes'
    : ls.phase === undefined
      ? 'half-time over: unknown'
      : 'half-time over: no'
  const bits = [ls.status, min, phase, ht].filter(Boolean)
  return `${home} ${scoreStr} ${away}  (${bits.join(' · ')})`
}

async function loadUefa() {
  try {
    return await import('../dist/index.modern.js')
  } catch {
    console.error(
      'Could not load dist/index.modern.js. Build the package first: npm run build'
    )
    process.exit(1)
  }
}

async function main() {
  const { json, includeLive, onlyAfterHalftime } = parseArgs(
    process.argv.slice(2)
  )
  const statuses = new Set(allowedStatuses(includeLive))

  const { getLivescore, getMatches, SortOrder } = await loadUefa()

  const livescore = await getLivescore()
  const inPlay = livescore.filter((l) => statuses.has(l.status))

  if (inPlay.length === 0) {
    console.log(
      `No ${[...statuses].join('/')} matches in the livescore feed right now.`
    )
    return
  }

  const matches = await getMatches(
    { matchId: inPlay.map((l) => l.id) },
    SortOrder.ASCENDING,
    inPlay.length,
    0
  )

  let ucl = matches.filter((m) => m.competition.id === UCL_COMPETITION_ID)
  const byId = new Map(inPlay.map((l) => [l.id, l]))

  if (ucl.length === 0) {
    console.log(
      `No UCL matches among ${inPlay.length} in-play fixture(s) (${[...statuses].join(', ')}).`
    )
    return
  }

  if (onlyAfterHalftime) {
    ucl = ucl.filter((m) => {
      const ls = byId.get(m.id)
      return ls ? isHalfTimeOver(ls.phase) : false
    })
    if (ucl.length === 0) {
      console.log(
        'No UCL matches past half-time right now (or phase not available yet).'
      )
      return
    }
  }

  if (json) {
    const payload = ucl.map((m) => {
      const ls = byId.get(m.id)
      return {
        halfTimeOver: ls ? isHalfTimeOver(ls.phase) : null,
        phase: ls?.phase ?? null,
        livescore: ls,
        match: m
      }
    })
    console.log(JSON.stringify(payload, null, 2))
    return
  }

  console.log(
    `UEFA Champions League — in-play (${[...statuses].join(', ')}), ${ucl.length} match(es)\n`
  )
  for (const m of ucl) {
    const ls = byId.get(m.id)
    if (!ls) continue
    console.log(formatRow(ls, m))
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
