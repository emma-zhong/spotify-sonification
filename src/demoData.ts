import type { ListeningTrack, TopTrackRange } from './types'

const titles = [
  'Soft Static', 'Late Bus', 'Glass Hours', 'Second Weather', 'Almost Home',
  'Blue Receipt', 'Small Signals', 'Afterimage', 'Night Window', 'Unsent',
  'Parallel Lines', 'Quiet Machinery', 'Borrowed Light', 'Half Awake', 'Side Street',
]
const artists = ['Mira Vale', 'North Loop', 'June Archive', 'Common Shapes', 'Osei Bloom', 'Static Garden', 'Lumen Club']
const genres = ['ambient', 'electronic', 'indie pop', 'art rock', 'soul', 'electronic', 'indie pop']
const albums = ['Ordinary Signals', 'The Long Way Back', 'Rooms in Motion', 'Night Index']
const releaseYears = [1998, 2007, 2018, 2024]
const contexts: ListeningTrack['context'][] = ['playlist', 'album', 'playlist', 'collection', 'artist']

export const demoTracks: ListeningTrack[] = Array.from({ length: 50 }, (_, index) => {
  const burst = index < 17 ? index * 3.5 : index < 33 ? 185 + (index - 17) * 7 : 640 + (index - 33) * 2.7
  const playedAt = new Date(Date.now() - (705 - burst) * 60_000)
  const artistIndex = (index * 3 + Math.floor(index / 8)) % artists.length
  const artist = artists[artistIndex]
  return {
    id: `demo-${index}`,
    name: titles[(index * 7) % titles.length],
    artists: index % 11 === 0 ? [artist, artists[(index + 2) % artists.length]] : [artist],
    artistGenre: genres[artistIndex],
    album: albums[index % albums.length],
    releaseYear: releaseYears[index % albums.length],
    durationMs: 132_000 + ((index * 37_000) % 218_000),
    playedAt: playedAt.toISOString(),
    context: contexts[index % contexts.length],
  }
}).reverse()

export function demoTopTracks(range: TopTrackRange): ListeningTrack[] {
  const offset = { short_term: 0, medium_term: 4, long_term: 9 }[range]
  return titles.map((_, index) => {
    const track = demoTracks[(index * 7 + offset) % titles.length]
    return { ...track, playedAt: undefined, context: 'unknown' }
  })
}
