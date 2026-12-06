import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, Headphones, Music2, Play, Square } from 'lucide-react'
import { demoTopTracks, demoTracks } from './demoData'
import { getMidi, playSonification, type SonificationRun } from './sonifier'
import { ledgerSteps, pitchNames, staffPitch } from './staff'
import { beginSpotifyLogin, disconnectSpotify, fetchSpotifyTracks, hasSpotifySession, loadArtistGenres, spotifyClientId } from './spotify'
import type { ListeningTrack, SonificationSettings, TrackRange } from './types'

const ranges: [TrackRange, string][] = [
  ['recent', 'Recently played'],
  ['short_term', 'Top songs · 4 weeks'],
  ['medium_term', 'Top songs · 6 months'],
  ['long_term', 'Top songs · 1 year'],
]
const keys = pitchNames
const keyChoices = keys.flatMap((name, key) => (['major', 'minor'] as const).map((keyMode) => ({
  value: key + ':' + keyMode,
  label: name + ' ' + keyMode,
  key,
  keyMode,
})))
const duration = (ms: number) => Math.floor(ms / 60_000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0')
const timeFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export default function App() {
  const [screen, setScreen] = useState<'welcome' | 'workspace' | 'methods'>('welcome')
  const [source, setSource] = useState<'sample' | 'spotify'>('sample')
  const [connected, setConnected] = useState(hasSpotifySession)
  const [range, setRange] = useState<TrackRange>('recent')
  const [tracks, setTracks] = useState(demoTracks)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [genreStatus, setGenreStatus] = useState<'idle' | 'loading' | 'loaded'>('idle')
  const [playing, setPlaying] = useState(false)
  const [activeNote, setActiveNote] = useState<number | null>(null)
  const playback = useRef<SonificationRun | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const trackList = useRef<HTMLOListElement>(null)
  const [recentSettings, setRecentSettings] = useState<SonificationSettings>({
    pitch: 'time', rhythm: 'gaps', timbre: 'context', tempo: 112, octave: 3, key: 0, keyMode: 'major',
  })
  const [topPitch, setTopPitch] = useState<SonificationSettings['pitch']>('rank')
  const [topRhythm, setTopRhythm] = useState<SonificationSettings['rhythm']>('even')
  const [topTimbre, setTopTimbre] = useState<SonificationSettings['timbre']>('single')

  const recent = range === 'recent'
  const genreCount = tracks.filter((track) => track.artistGenre).length
  const hasReleaseYear = tracks.some((track) => track.releaseYear !== undefined)
  const defaultPitch = recent ? 'time' : 'rank'
  const selected = recent ? recentSettings : {
    ...recentSettings, pitch: topPitch, rhythm: topRhythm, timbre: topTimbre,
  }
  const settings: SonificationSettings = {
    ...selected,
    pitch: (selected.pitch === 'genre' && !genreCount) || (selected.pitch === 'releaseYear' && !hasReleaseYear)
      ? defaultPitch
      : selected.pitch,
    timbre: selected.timbre === 'genre' && !genreCount ? 'single' : selected.timbre,
  }
  const orderedTracks = useMemo(() => recent ? [...tracks].reverse() : tracks, [recent, tracks])

  useEffect(() => {
    window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [screen])

  useEffect(() => {
    if (activeNote === null || !trackList.current) return
    const list = trackList.current
    const row = list.querySelector('.track-row.active')
    if (!row) return
    const rowRect = row.getBoundingClientRect()
    const listRect = list.getBoundingClientRect()
    if (rowRect.top < listRect.top) list.scrollTop += rowRect.top - listRect.top
    if (rowRect.bottom > listRect.bottom) list.scrollTop += rowRect.bottom - listRect.bottom
  }, [activeNote])

  function stopPlayback() {
    playback.current?.stop()
  }

  function navigate(next: typeof screen) {
    stopPlayback()
    setError('')
    setScreen(next)
  }

  function showSample() {
    setSource('sample')
    setRange('recent')
    setTracks(demoTracks)
    navigate('workspace')
  }

  async function loadTracks(nextRange: TrackRange, connect = false) {
    stopPlayback()
    setError('')
    if (!connect && source === 'sample') {
      setTracks(nextRange === 'recent' ? demoTracks : demoTopTracks(nextRange))
      setRange(nextRange)
      trackList.current?.scrollTo(0, 0)
      return
    }

    setLoading(true)
    try {
      if (connect) {
        await beginSpotifyLogin()
        setConnected(true)
      }
      const result = await fetchSpotifyTracks(nextRange)
      setTracks(result)
      setGenreStatus('idle')
      setRange(nextRange)
      trackList.current?.scrollTo(0, 0)
      if (connect) {
        setSource('spotify')
        navigate('workspace')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load Spotify tracks.')
    } finally {
      setLoading(false)
    }
  }

  async function enrichGenres() {
    setLoading(true)
    setGenreStatus('loading')
    setError('')
    try {
      setTracks(await loadArtistGenres(tracks))
      setGenreStatus('loaded')
    } catch {
      setGenreStatus('idle')
      setError('Could not load artist genres. Try again or reconnect to Spotify.')
    } finally {
      setLoading(false)
    }
  }

  function disconnect() {
    disconnectSpotify()
    setConnected(false)
    navigate('welcome')
  }

  function togglePlayback() {
    if (playing) {
      stopPlayback()
      return
    }
    try {
      playback.current = playSonification(orderedTracks, settings, setActiveNote, () => {
        playback.current = null
        setPlaying(false)
        setActiveNote(null)
      })
      setPlaying(true)
    } catch {
      setError('Audio is unavailable in this browser.')
    }
  }

  if (screen === 'welcome') {
    return (
      <main className="welcome">
        <div className="welcome-content">
          <span className="brand-icon"><Music2 aria-hidden="true" size={24} /></span>
          <h1 ref={heading} tabIndex={-1}>Spotify Data Sonification</h1>
          <p>Turn your listening history into sound.</p>
          <div className="welcome-actions">
            <button className="button primary" onClick={() => void loadTracks('recent', true)} disabled={loading || !spotifyClientId}>
              <Headphones size={18} />{loading ? 'Connecting…' : 'Connect Spotify'}
            </button>
            <button className="button" onClick={showSample} disabled={loading}>Use sample data</button>
          </div>
          {!spotifyClientId && <p className="fine-print">Spotify sign-in is unavailable on this build.</p>}
          {error && <p role="alert" className="error">{error}</p>}
          {connected && <button className="text-button" onClick={disconnect} disabled={loading}>Disconnect Spotify</button>}
        </div>
      </main>
    )
  }

  return (
    <div className="page">
      <header className="page-header">
        <button className="text-button" onClick={() => navigate(screen === 'methods' ? 'workspace' : 'welcome')} disabled={loading}>
          <ArrowLeft size={17} />{screen === 'methods' ? 'Back to sonification' : 'Change data source'}
        </button>
        <span className="source-label">{source === 'sample' ? 'Sample data' : 'Spotify data'}</span>
      </header>
      {screen === 'methods' ? <Methods heading={heading} /> : (
        <main>
          <h1 className="page-title" ref={heading} tabIndex={-1}>Listening sonification</h1>
          <div className="workspace">
            <section className="panel" aria-labelledby="visualization-heading">
              <div className="panel-heading">
                <h2 id="visualization-heading">Music visualization</h2>
                <button className="button primary play-button" onClick={togglePlayback} disabled={loading || !tracks.length}>
                  {playing ? <Square size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
                  {playing ? 'Stop' : 'Play'}
                </button>
              </div>
              <PitchStaff pitches={orderedTracks.map((_, index) => getMidi(index, orderedTracks, settings))} activeNote={activeNote} />
              <div className="visualization-caption"><span>{recent ? 'Oldest play' : 'Highest ranked'}</span><span>{recent ? 'Newest play' : 'Lowest ranked'}</span></div>
              <p className="play-status">{activeNote === null ? 'Treble staff · lines E4, G4, B4, D5, F5 from bottom to top. Horizontal spacing shows play order.' : 'Playing ' + orderedTracks[activeNote]?.name}</p>

              <fieldset className="controls" disabled={playing || loading}>
                <Select label="Pitch" value={settings.pitch}
                  options={[[defaultPitch, recent ? 'Time of day' : 'Track rank'], ['duration', 'Track duration'], ['artist', 'Primary artist'],
                    ...(hasReleaseYear ? [['releaseYear', 'Album release year'] as const] : []),
                    ...(genreCount ? [['genre', 'Artist genre'] as const] : [])]}
                  onChange={(pitch) => recent ? setRecentSettings({ ...recentSettings, pitch }) : setTopPitch(pitch)} />
                <Select label="Rhythm" value={settings.rhythm}
                  options={[...(recent ? [['gaps', 'Listening gaps'] as const] : []), ['even', 'Equal spacing'], ['duration', 'Track duration']]}
                  onChange={(rhythm) => recent ? setRecentSettings({ ...recentSettings, rhythm }) : setTopRhythm(rhythm)} />
                <Select label="Timbre" value={settings.timbre}
                  options={[...(recent ? [['context', 'Playback context'] as const] : []), ['single', 'Sine wave'], ['triangle', 'Triangle wave'],
                    ['duration', 'Track duration'], ...(genreCount ? [['genre', 'Artist genre'] as const] : [])]}
                  onChange={(timbre) => recent ? setRecentSettings({ ...recentSettings, timbre }) : setTopTimbre(timbre)} />
                <div className="bottom-controls">
                  <label className="tempo"><span>Tempo <output>{settings.tempo} BPM</output></span>
                    <input aria-label="Tempo" type="range" min="72" max="180" value={settings.tempo} onChange={(event) => setRecentSettings({ ...recentSettings, tempo: Number(event.target.value) })} />
                  </label>
                  <Select label="Key" value={settings.key + ':' + settings.keyMode}
                    options={keyChoices.map(({ value, label }) => [value, label])}
                    onChange={(value) => {
                      const choice = keyChoices.find((choice) => choice.value === value)
                      if (choice) setRecentSettings({ ...recentSettings, key: choice.key, keyMode: choice.keyMode })
                    }} />
                </div>
              </fieldset>
            </section>

            <section className="panel tracks-panel" aria-labelledby="tracks-heading">
              <div className="panel-heading"><h2 id="tracks-heading">Songs</h2><span className="track-count">{tracks.length} {recent ? 'plays' : 'tracks'}</span></div>
              <Select label="Listening view" value={range} options={ranges} onChange={(next) => void loadTracks(next)} disabled={loading} />
              <p className="list-caption">{recent
                ? 'Most recent first. Playback starts with the oldest play.'
                : 'Playback starts with the highest-ranked song. This view has no play timestamps or contexts.'}</p>
              {source === 'spotify' && tracks.some((track) => track.primaryArtistId) && genreStatus !== 'loaded' &&
                <button className="text-button" onClick={() => void enrichGenres()} disabled={loading || playing}>
                  {genreStatus === 'loading' ? 'Loading artist genres…' : 'Load artist genres'}
                </button>}
              {genreStatus === 'loaded' && <p role="status" className="list-caption">
                {genreCount ? `Artist genres available for ${genreCount} of ${tracks.length} entries.` : 'Spotify did not return artist genres for these songs.'}
              </p>}
              {loading && genreStatus !== 'loading' && <p role="status" className="list-caption">Loading Spotify tracks…</p>}
              {error && <p role="alert" className="error">{error}</p>}
              {!tracks.length && <p className="list-caption">No tracks found in this view.</p>}
              <ol className="track-list" ref={trackList} tabIndex={0} aria-label={recent ? 'Recently played songs' : 'Ranked top songs'} aria-busy={loading}>
                {tracks.map((track, index) => {
                  const playbackIndex = recent ? tracks.length - 1 - index : index
                  const active = activeNote === playbackIndex
                  const midi = getMidi(playbackIndex, orderedTracks, settings)
                  const note = staffPitch(midi).label
                  return (
                    <li className={'track-row' + (active ? ' active' : '')} key={track.id} aria-current={active ? 'true' : undefined}>
                      <span className="track-index">{index + 1}</span>
                      <span className="track-cover">{track.image ? <img src={track.image} alt="" loading="lazy" /> : <Music2 size={16} />}</span>
                      <span className="track-name">
                        <strong>{track.name}</strong><span>{track.artists.join(', ')}</span>
                        {(track.releaseYear || track.artistGenre) && <span>{[track.releaseYear, track.artistGenre].filter(Boolean).join(' · ')}</span>}
                        {track.playedAt && <time dateTime={track.playedAt}>{timeFormat.format(new Date(track.playedAt))}</time>}
                      </span>
                      <span className="track-detail"><strong>{note}</strong>{duration(track.durationMs)}</span>
                    </li>
                  )
                })}
              </ol>
              <button className="text-button methods-link" onClick={() => navigate('methods')} disabled={loading}>Methods &amp; Conclusions <ArrowRight size={17} /></button>
            </section>
          </div>
        </main>
      )}
    </div>
  )
}

function PitchStaff({ pitches, activeNote }: { pitches: number[]; activeNote: number | null }) {
  const scroll = useRef<HTMLDivElement>(null)
  const width = Math.max(280, 52 + pitches.length * 24)
  const y = (step: number) => 110 - step * 5

  useEffect(() => {
    if (activeNote === null || !scroll.current) return
    const x = 49 + activeNote * 24
    const box = scroll.current
    if (x + 14 > box.scrollLeft + box.clientWidth || x - 14 < box.scrollLeft) {
      box.scrollLeft = Math.max(0, x - box.clientWidth / 2)
    }
  }, [activeNote])

  return (
    <div className="staff-scroll" ref={scroll} tabIndex={0} aria-label="Scrollable treble staff">
      <svg className="pitch-staff" width={width} height="164" role="img" aria-label="Pitches on a treble staff in playback order">
        {[0, 2, 4, 6, 8].map((step) => <line className="staff-line" key={step} x1="10" x2={width - 10} y1={y(step)} y2={y(step)} />)}
        <text className="staff-clef" x="12" y="107">𝄞</text>
        {pitches.map((midi, index) => {
          const { step, accidental, label } = staffPitch(midi)
          const x = 49 + index * 24
          return (
            <g key={index} className={activeNote === index ? 'staff-note active' : 'staff-note'}>
              <title>{label}</title>
              {ledgerSteps(step).map((line) => <line className="ledger-line" key={line} x1={x - 8} x2={x + 8} y1={y(line)} y2={y(line)} />)}
              {accidental && <text className="staff-accidental" x={x - 13} y={y(step) + 4}>{accidental}</text>}
              <ellipse cx={x} cy={y(step)} rx="5.5" ry="3.7" transform={`rotate(-18 ${x} ${y(step)})`} />
            </g>
          )
        })}
      </svg>
    </div>
  )
}

function Select<Value extends string>({ label, options, value, onChange, disabled }: {
  label: string
  options: ReadonlyArray<readonly [Value, string]>
  value: Value
  onChange: (value: Value) => void
  disabled?: boolean
}) {
  return (
    <label className="select-field">
      <span>{label}</span>
      <span className="select-input">
        <select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value as Value)}>
          {options.map(([key, text]) => <option value={key} key={key}>{text}</option>)}
        </select>
        <ChevronDown size={16} aria-hidden="true" />
      </span>
    </label>
  )
}

function Methods({ heading }: { heading: React.Ref<HTMLHeadingElement> }) {
  return (
    <main className="methods">
      <h1 className="page-title" ref={heading} tabIndex={-1}>Methods &amp; Conclusions</h1>
      <section className="panel">
        <h2>From listening data to sound</h2>
        <p>Each play or ranked song becomes one synthesized note. The app uses track metadata and generates its own audio in the browser.</p>
        <dl>
          <dt>Pitch and key</dt><dd>Map listening data to a note in the selected scale. Newer album releases sound higher in the release-year mapping. In the genre mapping, labels are assigned pitches in alphabetical order.</dd>
          <dt>Rhythm and tempo</dt><dd>Choose equal spacing, gaps between recent plays, or track duration. Duration-based rhythm leaves more space after longer songs. The tempo slider sets the speed of the synthesized sequence.</dd>
          <dt>Timbre</dt><dd>Choose one wave shape or vary the sound by playback context, artist genre, or track duration. Longer tracks sound brighter in the duration mapping. Genres share a small set of wave shapes.</dd>
        </dl>
      </section>
      <section className="panel">
        <h2>What the data can tell us</h2>
        <p>Recent plays can reveal clusters or long pauses. Top songs reflect Spotify’s estimate of listening affinity over roughly four weeks, six months, or a year. They don’t provide play counts or the times and contexts of individual plays.</p>
        <p>Release year refers to the listed album or single. The genre label uses the first tag Spotify returns for the primary artist, so it can miss what makes a specific song distinctive. Missing years or genres use a middle-range pitch when mapped to pitch. Missing genres use a sine wave when mapped to timbre.</p>
        <p>Track BPM and danceability require Spotify’s restricted Audio Features endpoint.</p>
        <p>A repeated song could come from a favorite album, a shared speaker, or an accidental loop. The app makes parts of the listening record audible, while the reasons behind the record stay with the listener.</p>
      </section>
      <section className="panel">
        <h2>Sources and credits</h2>
        <p>Music 128: Music &amp; Data. The app draws on class discussions of streaming, surveillance, and levels of representation. Built with assistance from OpenAI Codex.</p>
        <ul>
          <li><a href="https://developer.spotify.com/documentation/web-api/reference/get-recently-played">Spotify Recently Played Tracks</a></li>
          <li><a href="https://developer.spotify.com/documentation/web-api/reference/get-users-top-artists-and-tracks">Spotify Top Items</a></li>
          <li><a href="https://developer.spotify.com/documentation/web-api/reference/get-an-artist">Spotify Artist Metadata</a></li>
          <li><a href="https://medium.com/@astromattrusso/sonification-101-how-to-convert-data-into-music-with-python-71a6dd67751c">Matt Russo’s Sonification 101</a></li>
        </ul>
      </section>
    </main>
  )
}
