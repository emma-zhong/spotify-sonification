export type ListeningTrack = {
  id: string
  name: string
  artists: string[]
  artistGenre?: string
  album: string
  releaseYear?: number
  rank?: number
  image?: string
  durationMs: number
  playedAt?: string
  context: 'playlist' | 'album' | 'artist' | 'collection' | 'unknown'
}

export type TopTrackRange = 'short_term' | 'medium_term' | 'long_term'
export type TrackRange = 'recent' | TopTrackRange

export type PitchMapping = 'time' | 'artist' | 'rank' | 'releaseYear' | 'genre'
export type RhythmMapping = 'gaps' | 'even' | 'duration'
export type KeyMode = 'major' | 'minor'
export type NoteCount = 1 | 2 | 3 | 4

export type SonificationSettings = {
  pitch: PitchMapping
  rhythm: RhythmMapping
  noteCount: NoteCount
  tempo: number
  octave: number
  key: number
  keyMode: KeyMode
}
