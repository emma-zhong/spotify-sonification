import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, Headphones, Music2, Play, Square } from 'lucide-react'
import { demoTopTracks, demoTracks } from './demoData'
import { getMidi, playSonification, playTrackPhrase, type SonificationRun } from './sonifier'
import { pitchNames, staffPitch } from './staff'
import { beginSpotifyLogin, disconnectSpotify, fetchSpotifyTracks, hasSpotifySession, spotifyClientId } from './spotify'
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
const localDayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

export default function App() {
  const [screen, setScreen] = useState<'welcome' | 'workspace' | 'methods'>('welcome')
  const [source, setSource] = useState<'sample' | 'spotify'>('sample')
  const [connected, setConnected] = useState(hasSpotifySession)
  const [range, setRange] = useState<TrackRange>('recent')
  const [tracks, setTracks] = useState(demoTracks)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [playing, setPlaying] = useState(false)
  const [activeNote, setActiveNote] = useState<number | null>(null)
  const [previewTrackId, setPreviewTrackId] = useState<string | null>(null)
  const [hoverTrackId, setHoverTrackId] = useState<string | null>(null)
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
      playback.current?.stop()
      playback.current = playSonification(orderedTracks, settings, setActiveNote, () => {
        playback.current = null
        setPreviewTrackId(null)
        setPlaying(false)
        setActiveNote(null)
      })
      setPlaying(true)
    } catch {
      setError('Audio is unavailable in this browser.')
    }
  }

  function previewTrack(track: ListeningTrack) {
    if (playing || loading) return
    const index = orderedTracks.findIndex((item) => item.id === track.id)
    if (index < 0 || previewTrackId === track.id) return
    playback.current?.stop()
    setPreviewTrackId(track.id)
    setActiveNote(index)
    try {
      let run: SonificationRun
      run = playTrackPhrase(index, orderedTracks, settings, () => {
        if (playback.current !== run) return
        playback.current = null
        setPreviewTrackId(null)
        setActiveNote(null)
      })
      playback.current = run
    } catch {
      setPreviewTrackId(null)
      setActiveNote(null)
      setError('Audio is unavailable in this browser.')
    }
  }

  function stopPreview(trackId: string) {
    if (previewTrackId !== trackId || playing) return
    playback.current?.stop()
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
              <ListeningClock
                tracks={tracks}
                orderedTracks={orderedTracks}
                activeNote={activeNote}
                previewTrackId={previewTrackId}
                onPreview={previewTrack}
                onStopPreview={stopPreview}
                onHoverTrack={setHoverTrackId}
              />
              <p className="play-status" aria-live="polite">{(() => {
                const activeTrack = activeNote === null ? undefined : orderedTracks[activeNote]
                const hoveredTrack = hoverTrackId ? tracks.find((track) => track.id === hoverTrackId) : undefined
                const shownTrack = playing ? activeTrack : hoveredTrack ?? activeTrack
                if (shownTrack) return `♪ ${shownTrack.name} · ${shownTrack.artists.join(', ')}`
                return recent ? 'Hover a circle to hear its four-note phrase. Angle shows time of day; rings show listening day.' : 'Hover a circle to hear its four-note phrase. Top songs have no play times, so they are arranged by rank.'
              })()}</p>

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
              {loading && <p role="status" className="list-caption">Loading Spotify tracks…</p>}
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

function ListeningClock({ tracks, orderedTracks, activeNote, previewTrackId, onPreview, onStopPreview, onHoverTrack }: {
  tracks: ListeningTrack[]
  orderedTracks: ListeningTrack[]
  activeNote: number | null
  previewTrackId: string | null
  onPreview: (track: ListeningTrack) => void
  onStopPreview: (trackId: string) => void
  onHoverTrack: (trackId: string | null) => void
}) {
  const width = 360
  const center = width / 2
  const dated = tracks.map((track) => Date.parse(track.playedAt ?? '')).filter(Number.isFinite)
  const dayKeys = [...new Set(dated.map((date) => localDayKey(new Date(date))))].sort()
  const dateIndex = new Map(dayKeys.map((day, index) => [day, index]))
  const durations = tracks.map((track) => track.durationMs)
  const minDuration = Math.min(...durations)
  const maxDuration = Math.max(...durations)
  const hasTimestamps = tracks.some((track) => Number.isFinite(Date.parse(track.playedAt ?? '')))
  const points = spreadClockPoints(tracks.map((track, index) => {
    const parsed = Date.parse(track.playedAt ?? '')
    const hasDate = Number.isFinite(parsed)
    const date = hasDate ? new Date(parsed) : null
    const hour = date ? date.getHours() % 12 + date.getMinutes() / 60 + date.getSeconds() / 3600 : index / Math.max(1, tracks.length) * 12
    const angle = hour / 12 * Math.PI * 2 - Math.PI / 2
    const day = date ? dateIndex.get(localDayKey(date)) ?? 0 : 0
    const radius = dayKeys.length > 1 ? 72 + day / (dayKeys.length - 1) * 58 : 102
    return { angle, radius, date }
  }), center)

  return (
    <>
      <div className="clock-meta"><strong>{tracks.length} {hasTimestamps ? 'plays' : 'tracks'}</strong><span>{hasTimestamps ? 'AM/PM shown on focus or hover' : 'Arranged by rank'}</span></div>
      <div className="clock-wrap">
        <svg className="listening-clock" viewBox={`0 0 ${width} ${width}`} role="group" aria-label="Listening clock. Hover or focus a circle to hear its musical phrase.">
          <circle className="clock-face" cx={center} cy={center} r="139" />
          {[70, 100, 130].map((radius) => <circle className="clock-ring" key={radius} cx={center} cy={center} r={radius} />)}
          {Array.from({ length: 60 }, (_, minute) => {
            const angle = minute / 60 * Math.PI * 2 - Math.PI / 2
            const major = minute % 5 === 0
            const inner = major ? 130 : 134
            const outer = 139
            return <line className={major ? 'clock-tick clock-tick-major' : 'clock-tick'} key={minute}
              x1={center + Math.cos(angle) * inner} y1={center + Math.sin(angle) * inner}
              x2={center + Math.cos(angle) * outer} y2={center + Math.sin(angle) * outer} />
          })}
          {Array.from({ length: 12 }, (_, index) => {
            const hour = index === 0 ? 12 : index
            const angle = index / 12 * Math.PI * 2 - Math.PI / 2
            return <text className="clock-label" key={hour}
              x={center + Math.cos(angle) * 154} y={center + Math.sin(angle) * 154 + 4}
              textAnchor="middle">{hour}</text>
          })}
          <line className="clock-hand clock-hand-hour" x1={center} y1={center} x2={center} y2={center - 45} />
          <line className="clock-hand clock-hand-minute" x1={center} y1={center} x2={center} y2={center - 62} />
          {tracks.map((track, index) => {
            const { x, y } = points[index]
            const date = points[index].date
            const normalized = (track.durationMs - minDuration) / Math.max(1, maxDuration - minDuration)
            const hue = 225 - normalized * 195
            const playbackIndex = orderedTracks.findIndex((item) => item.id === track.id)
            const active = activeNote === playbackIndex
            const color = `hsla(${hue}, 76%, 55%, .62)`
            return (
              <g className="clock-mark" key={track.id}>
                <circle
                  className="clock-hit-area"
                  cx={x} cy={y} r="10"
                  role="button" tabIndex={0}
                  aria-label={`${track.name} by ${track.artists.join(', ')}, ${duration(track.durationMs)}${date ? `, ${timeFormat.format(date)}` : `, rank ${index + 1}`}. Hover or focus to hear phrase.`}
                  onMouseEnter={() => { onHoverTrack(track.id); onPreview(track) }}
                  onMouseLeave={() => { onHoverTrack(null); onStopPreview(track.id) }}
                  onFocus={() => { onHoverTrack(track.id); onPreview(track) }}
                  onBlur={() => { onHoverTrack(null); onStopPreview(track.id) }}
                  onClick={() => onPreview(track)}
                >
                  <title>{`${track.name} · ${track.artists.join(', ')} · ${duration(track.durationMs)}`}</title>
                </circle>
                <circle className={'clock-point' + (active || previewTrackId === track.id ? ' clock-point-active' : '')}
                  cx={x} cy={y} r="7" fill={color} stroke={`hsl(${hue}, 72%, 43%)`} pointerEvents="none" />
              </g>
            )
          })}
          <circle className="clock-hand-pin" cx={center} cy={center} r="4" />
        </svg>
      </div>
      <div className="clock-legend" aria-label="Track duration color legend">
        <span>Short</span><span className="duration-gradient" /><span>Long</span>
      </div>
    </>
  )
}

function spreadClockPoints(targets: { angle: number; radius: number; date: Date | null }[], center: number) {
  const points = targets.map(({ angle, radius, date }) => ({
    x: center + Math.cos(angle) * radius,
    y: center + Math.sin(angle) * radius,
    targetX: center + Math.cos(angle) * radius,
    targetY: center + Math.sin(angle) * radius,
    date,
  }))

  for (let iteration = 0; iteration < 110; iteration += 1) {
    points.forEach((point) => {
      point.x += (point.targetX - point.x) * 0.018
      point.y += (point.targetY - point.y) * 0.018
    })
    for (let first = 0; first < points.length; first += 1) {
      for (let second = first + 1; second < points.length; second += 1) {
        const a = points[first]
        const b = points[second]
        let dx = b.x - a.x
        let dy = b.y - a.y
        let distance = Math.hypot(dx, dy)
        if (distance >= 23) continue
        if (distance < 0.01) {
          const angle = (first * 127.1 + second * 311.7) * Math.PI / 180
          dx = Math.cos(angle)
          dy = Math.sin(angle)
          distance = 1
        }
        const push = (23 - distance) * 0.24
        const offsetX = dx / distance * push
        const offsetY = dy / distance * push
        a.x -= offsetX
        a.y -= offsetY
        b.x += offsetX
        b.y += offsetY
      }
    }
    points.forEach((point) => {
      const dx = point.x - center
      const dy = point.y - center
      const distance = Math.hypot(dx, dy)
      const bounded = Math.max(62, Math.min(135, distance))
      if (distance > 0) {
        point.x = center + dx / distance * bounded
        point.y = center + dy / distance * bounded
      }
    })
  }
  return points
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
        <p>Each play or ranked song becomes a four-note motif, with a bass note underneath. Its root follows the selected pitch mapping, while a stable pattern based on the song and artist makes repeat plays recognizable. The app synthesizes this audio in the browser.</p>
        <dl>
          <dt>Pitch and key</dt><dd>Map listening data to a note in the selected scale. Newer album releases sound higher in the release-year mapping. In the genre mapping, labels are assigned pitches in alphabetical order.</dd>
          <dt>Rhythm and tempo</dt><dd>Phrase spacing follows the selected rhythm: even spacing, pauses based on the previous track’s duration, or compressed gaps between recent plays. Tempo sets the sequence speed.</dd>
          <dt>Timbre</dt><dd>Choose one wave shape or vary the sound by playback context, artist genre, or track duration. Longer tracks sound brighter in the duration mapping. Genres share a small set of wave shapes.</dd>
        </dl>
      </section>
      <section className="panel">
        <h2>What the data can tell us</h2>
        <p>Recent plays can reveal clusters or long pauses. Top songs reflect Spotify’s estimate of listening affinity over roughly four weeks, six months, or a year. They don’t provide play counts or the times and contexts of individual plays.</p>
        <p>Release year refers to the listed album or single. Missing years use a middle-range pitch in the release-year mapping. Genre mappings use fictional artist labels in the sample data.</p>
        <p>Track BPM and danceability require Spotify’s restricted Audio Features endpoint.</p>
        <p>A repeated song could come from a favorite album, a shared speaker, or an accidental loop. The app makes parts of the listening record audible, while the reasons behind the record stay with the listener.</p>
      </section>
      <section className="panel">
        <h2>Sources and credits</h2>
        <p>Music 128: Music &amp; Data. The app draws on class discussions of streaming, surveillance, and levels of representation. Built with assistance from OpenAI Codex.</p>
        <ul>
          <li><a href="https://developer.spotify.com/documentation/web-api/reference/get-recently-played">Spotify Recently Played Tracks</a></li>
          <li><a href="https://developer.spotify.com/documentation/web-api/reference/get-users-top-artists-and-tracks">Spotify Top Items</a></li>
          <li><a href="https://medium.com/@astromattrusso/sonification-101-how-to-convert-data-into-music-with-python-71a6dd67751c">Matt Russo’s Sonification 101</a></li>
        </ul>
      </section>
    </main>
  )
}
