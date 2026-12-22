/**
 * Fuzzy matching: a query matches text that has its characters in order, not
 * necessarily together, so "hsaw" finds "herman-saw".
 */

export interface Match {
  /** higher is better */
  score: number
  /** which characters of the text matched, for highlighting */
  at: number[]
}

const isStart = (text: string, i: number) => i === 0 || /[\s\-_]/.test(text[i - 1])

/** Match the query's characters in order, taking the best placement of each */
export const fuzzyMatch = (query: string, text: string): Match | null => {
  const needle = query.toLowerCase().replace(/\s+/g, '')
  const haystack = text.toLowerCase()
  if (!needle) return { score: 0, at: [] }

  // best[i][j]: the best score matching the first i characters of the query, the last of them at text position j
  const n = needle.length
  const m = haystack.length
  if (n > m) return null

  const score: number[][] = Array.from({ length: n }, () => new Array(m).fill(-Infinity))
  const from: number[][] = Array.from({ length: n }, () => new Array(m).fill(-1))

  for (let i = 0; i < n; i++) {
    for (let j = i; j < m; j++) {
      if (haystack[j] !== needle[i]) continue

      // a start of a word, or the very start, is worth more
      const bonus = (isStart(haystack, j) ? 8 : 0) + (j === 0 ? 4 : 0)
      if (i === 0) {
        // matching late in the text counts against it
        score[i][j] = 1 + bonus - Math.min(j, 6) * 0.5
        continue
      }

      for (let k = i - 1; k < j; k++) {
        if (score[i - 1][k] === -Infinity) continue
        // adjacent characters are the strongest sign; a long gap costs a little
        const link = k === j - 1 ? 6 : -Math.min(j - k - 1, 5) * 0.5
        const total = score[i - 1][k] + 1 + bonus + link
        if (total > score[i][j]) {
          score[i][j] = total
          from[i][j] = k
        }
      }
    }
  }

  let end = -1
  for (let j = 0; j < m; j++) if (score[n - 1][j] > (end < 0 ? -Infinity : score[n - 1][end])) end = j
  if (end < 0 || score[n - 1][end] === -Infinity) return null

  const at: number[] = []
  for (let i = n - 1, j = end; i >= 0; j = from[i][j], i--) at.unshift(j)

  // among equal matches the shorter text is the closer one
  return { score: score[n - 1][end] - m * 0.05 + (haystack === needle ? 20 : 0), at }
}

/** The items that match, best first */
export const fuzzyFilter = <T>(query: string, list: T[], text: (item: T) => string, limit = Infinity) =>
  list
    .flatMap(item => {
      const match = fuzzyMatch(query, text(item))
      return match ? [{ item, ...match }] : []
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
