export type ListeningTrack = {
  id: string
  name: string
  artists: string[]
  primaryArtistId?: string
  artistGenre?: string
  album: string
  releaseYear?: number
  image?: string
  durationMs: number
  playedAt?: string
  context: 'playlist' | 'album' | 'artist' | 'collection' | 'unknown'
}

export type TopTrackRange = 'short_term' | 'medium_term' | 'long_term'
export type TrackRange = 'recent' | TopTrackRange

export type PitchMapping = 'time' | 'duration' | 'artist' | 'rank' | 'releaseYear' | 'genre'
export type RhythmMapping = 'gaps' | 'even' | 'duration'
export type TimbreMapping = 'context' | 'single' | 'triangle' | 'genre' | 'duration'
export type KeyMode = 'major' | 'minor'

export type SonificationSettings = {
  pitch: PitchMapping
  rhythm: RhythmMapping
  timbre: TimbreMapping
  tempo: number
  octave: number
  key: number
  keyMode: KeyMode
}
