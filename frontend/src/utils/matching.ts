/**
 * Finding a name by a few letters of it, for the quick-access list.
 *
 * Deliberately simple: a person typing three letters wants the channel whose
 * name starts with them, and after that one where a word does. Fuzzy
 * matching across letters ("gnrl" for "general") finds more and surprises
 * more, and in a list that opens a room on Enter, a surprise is a wrong room.
 */

/** Lower case, without accents: "Müller" is found by "mu" and by "mü". */
function folded(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

const WORD_BREAK = /[\s\-_#.:@/]+/

/**
 * How well one typed word fits a text: 0 the text starts with it, 1 a word
 * in it does, 2 it is somewhere inside, null not at all.
 */
function wordRank(word: string, text: string): number | null {
  if (text.startsWith(word)) return 0
  if (text.split(WORD_BREAK).some((part) => part.startsWith(word))) return 1
  if (text.includes(word)) return 2
  return null
}

/**
 * How well what was typed fits a name, lower is better, or null if it does
 * not. Every typed word has to fit, in any order, so "set dis" finds
 * "Display settings". `keywords`, other words a thing is known by, count
 * too, but always below a fit on the name itself.
 */
export function matchRank(query: string, name: string, keywords = ''): number | null {
  const words = folded(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return 0
  const inName = folded(name)
  const inBoth = `${inName} ${folded(keywords)}`

  const onName = words.map((word) => wordRank(word, inName))
  if (onName.every((rank) => rank !== null)) return Math.max(...(onName as number[]))
  // Each word on its own may also come from the keywords.
  if (words.every((word) => wordRank(word, inBoth) !== null)) return 4
  return null
}

/** What fits, best first; equally good ones keep the order they came in. */
export function ranked<T>(query: string, items: readonly T[], nameOf: (item: T) => string, keywordsOf?: (item: T) => string): T[] {
  return items
    .map((item, index) => ({ item, index, rank: matchRank(query, nameOf(item), keywordsOf?.(item)) }))
    .filter((entry): entry is { item: T; index: number; rank: number } => entry.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.item)
}
