import type { ListeningTrack } from './types'

export type PlaybackOrder = 'oldest' | 'newest' | 'time' | 'rank' | 'releaseYear' | 'shortest' | 'longest'

export function orderTracks(tracks: ListeningTrack[], order: PlaybackOrder, recent: boolean) {
  const entries = tracks.map((track, index) => recent ? track : { ...track, rank: index + 1 })
  if (order === 'rank') return entries

  function sortValue(track: ListeningTrack) {
    if (order === 'releaseYear') return track.releaseYear
    if (order === 'shortest') return track.durationMs
    if (order === 'longest') return -track.durationMs
    const timestamp = Date.parse(track.playedAt ?? '')
    if (!Number.isFinite(timestamp)) return undefined
    if (order === 'oldest') return timestamp
    if (order === 'newest') return -timestamp
    const date = new Date(timestamp)
    return date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds()
  }

  return entries.sort((a, b) => {
    const first = sortValue(a)
    const second = sortValue(b)
    if (first === undefined) return second === undefined ? 0 : 1
    if (second === undefined) return -1
    return first - second
  })
}
