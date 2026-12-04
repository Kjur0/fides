export interface StvRoundLog {
  round: number
  tallies: Record<string, number>
  quota: number
  electedThisRound: string[]
  eliminatedThisRound: string | null
}

export interface StvOutcome {
  seats: number
  quota: number
  electedCandidates: string[]
  rounds: StvRoundLog[]
}

interface WeightedBallot {
  ranking: string[]
  weight: number
}

function round6(n: number): number {
  return Math.round(n * 1_000_000) / 1_000_000
}

export function runStvTally(
  candidates: string[],
  rankings: string[][],
  seats = 1
): StvOutcome {
  const effectiveSeats = Math.max(1, Math.min(seats, candidates.length))
  const totalValid = rankings.length

  if (totalValid === 0 || candidates.length === 0) {
    return {
      seats: effectiveSeats,
      quota: 0,
      electedCandidates: [],
      rounds: [],
    }
  }

  // Droop quota: floor(totalValid / (seats + 1)) + 1
  const quota = Math.floor(totalValid / (effectiveSeats + 1)) + 1

  const ballots: WeightedBallot[] = rankings.map((r) => ({
    ranking: [...r],
    weight: 1,
  }))

  const elected: string[] = []
  const eliminated = new Set<string>()
  const rounds: StvRoundLog[] = []

  let roundNum = 0

  while (elected.length < effectiveSeats) {
    const hopeful = candidates.filter(
      (c) => !elected.includes(c) && !eliminated.has(c)
    )

    if (hopeful.length === 0) break

    // If remaining hopeful candidates equal remaining seats, elect all remaining
    if (hopeful.length <= effectiveSeats - elected.length) {
      elected.push(...hopeful)
      rounds.push({
        round: ++roundNum,
        tallies: Object.fromEntries(hopeful.map((c) => [c, 0])),
        quota,
        electedThisRound: [...hopeful],
        eliminatedThisRound: null,
      })
      break
    }

    roundNum++
    const activeSet = new Set(hopeful)
    const tallies: Record<string, number> = Object.fromEntries(
      hopeful.map((c) => [c, 0])
    )

    for (const b of ballots) {
      const topChoice = b.ranking.find((c) => activeSet.has(c))
      if (topChoice) {
        tallies[topChoice] = round6(tallies[topChoice] + b.weight)
      }
    }

    // Check candidates meeting or exceeding Droop quota (highest first)
    const aboveQuota = hopeful
      .filter((c) => tallies[c] >= quota)
      .sort((a, b) => tallies[b] - tallies[a] || a.localeCompare(b))

    if (aboveQuota.length > 0) {
      const newlyElected: string[] = []
      for (const winner of aboveQuota) {
        if (elected.length >= effectiveSeats) break
        elected.push(winner)
        newlyElected.push(winner)

        const winnerVotes = tallies[winner]
        const surplus = Math.max(0, winnerVotes - quota)
        const transferFactor = winnerVotes > 0 ? surplus / winnerVotes : 0

        for (const b of ballots) {
          const topChoice = b.ranking.find((c) => activeSet.has(c))
          if (topChoice === winner) {
            b.weight = round6(b.weight * transferFactor)
          }
        }
      }

      rounds.push({
        round: roundNum,
        tallies,
        quota,
        electedThisRound: newlyElected,
        eliminatedThisRound: null,
      })
      continue
    }

    // No candidate reached quota -> eliminate lowest-polling hopeful candidate (deterministic tie-break)
    const lowest = [...hopeful].sort(
      (a, b) => tallies[a] - tallies[b] || a.localeCompare(b)
    )[0]

    eliminated.add(lowest)
    rounds.push({
      round: roundNum,
      tallies,
      quota,
      electedThisRound: [],
      eliminatedThisRound: lowest,
    })
  }

  return {
    seats: effectiveSeats,
    quota,
    electedCandidates: elected,
    rounds,
  }
}
