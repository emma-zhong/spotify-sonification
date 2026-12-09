import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, Music2, Play, Square } from 'lucide-react'
import { demoTopTracks, demoTracks } from './demoData'
import { getMidi, playSonification, playTrackPhrase, type SonificationRun } from './sonifier'
import { pitchNames, staffPitch } from './staff'
import { orderTracks, type PlaybackOrder } from './playbackOrder'
import { beginSpotifyLogin, disconnectSpotify, fetchSpotifyTracks, hasSpotifySession, spotifyClientId } from './spotify'
import type { ListeningTrack, NoteCount, SonificationSettings, TrackRange } from './types'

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
  const [screen, setScreen] = useState<'welcome' | 'workspace' | 'methods' | 'conclusions'>('welcome')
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
    pitch: 'time', rhythm: 'gaps', noteCount: 4, tempo: 112, octave: 3, key: 0, keyMode: 'major',
  })
  const [topPitch, setTopPitch] = useState<SonificationSettings['pitch']>('rank')
  const [topRhythm, setTopRhythm] = useState<SonificationSettings['rhythm']>('even')
  const [recentOrder, setRecentOrder] = useState<PlaybackOrder>('oldest')
  const [topOrder, setTopOrder] = useState<PlaybackOrder>('rank')

  const recent = range === 'recent'
  const Visualization = recent ? ListeningClock : ReleaseYears
  const genreCount = tracks.filter((track) => track.artistGenre).length
  const hasReleaseYear = tracks.some((track) => track.releaseYear !== undefined)
  const defaultPitch = recent ? 'time' : 'rank'
  const selected = recent ? recentSettings : {
    ...recentSettings, pitch: topPitch, rhythm: topRhythm,
  }
  const settings: SonificationSettings = {
    ...selected,
    pitch: (selected.pitch === 'genre' && !genreCount) || (selected.pitch === 'releaseYear' && !hasReleaseYear)
      ? defaultPitch
      : selected.pitch,
  }
  const orderOptions: [PlaybackOrder, string][] = recent
    ? [['oldest', 'Oldest play first'], ['newest', 'Newest play first'], ['time', 'Time of day played']]
    : [['rank', 'Highest rank first']]
  if (hasReleaseYear) orderOptions.push(['releaseYear', 'Earliest release year first'])
  orderOptions.push(['shortest', 'Shortest track first'], ['longest', 'Longest track first'])
  const selectedOrder = recent ? recentOrder : topOrder
  const order = orderOptions.some(([value]) => value === selectedOrder) ? selectedOrder : orderOptions[0][0]
  const orderedTracks = useMemo(() => orderTracks(tracks, order, recent), [tracks, order, recent])
  const playbackIndexes = useMemo(() => new Map(orderedTracks.map((track, index) => [track.id, index])), [orderedTracks])
  const playbackProgress = activeNote === null ? 0 : (activeNote + 1) / Math.max(1, orderedTracks.length) * 100
  const showingDetails = screen === 'methods' || screen === 'conclusions'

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
          <AnimatedWelcomeTitle heading={heading} />
          <p>Turn your listening history into sound.</p>
          <div className="welcome-actions">
            <button className="button primary" onClick={() => void loadTracks('recent', true)} disabled={loading || !spotifyClientId}>
              {loading ? 'Connecting…' : 'Connect Spotify'}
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
        <button className="text-button" onClick={() => navigate(showingDetails ? 'workspace' : 'welcome')} disabled={loading}>
          <ArrowLeft size={17} />{showingDetails ? 'Back to sonification' : 'Change data source'}
        </button>
        {source === 'spotify'
          ? <button className="text-button" onClick={disconnect} disabled={loading}>Disconnect Spotify</button>
          : <span className="source-label">Using sample data</span>}
      </header>
      {screen === 'methods' ? <Methods heading={heading} /> : screen === 'conclusions' ? <Conclusions heading={heading} /> : (
        <main>
          <h1 className="page-title" ref={heading} tabIndex={-1}>Listening sonification</h1>
          <div className="workspace">
            <section className="panel" aria-labelledby="visualization-heading">
              <div className="panel-heading">
                <h2 id="visualization-heading">{recent ? 'Listening clock' : 'Top songs'}</h2>
                <button className="button primary play-button" onClick={togglePlayback} disabled={loading || !tracks.length}>
                  {playing ? <Square size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
                  {playing ? 'Stop' : 'Play'}
                </button>
              </div>
              <Visualization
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
                if (shownTrack) return `♪ ${shownTrack.name} · ${shownTrack.artists.join(', ')}${recent ? '' : ' · ' + (shownTrack.releaseYear ?? 'Unknown year')}`
                return ''
              })()}</p>
              <div className={'playback-progress' + (playing ? ' visible' : '')}
                role={playing ? 'progressbar' : undefined} aria-hidden={!playing}
                aria-label={playing ? 'Sonification playback progress' : undefined}
                aria-valuemin={playing ? 0 : undefined} aria-valuemax={playing ? orderedTracks.length : undefined}
                aria-valuenow={playing ? (activeNote ?? -1) + 1 : undefined}>
                <span style={{ width: playbackProgress + '%' }} />
              </div>

              <fieldset className="controls" disabled={playing || loading}>
                <Select label="Playback order" value={order} options={orderOptions}
                  onChange={(next) => {
                    stopPlayback()
                    if (recent) setRecentOrder(next)
                    else setTopOrder(next)
                  }} />
                <Select label="Pitch" value={settings.pitch}
                  options={[[defaultPitch, recent ? 'Time of day' : 'Track rank'], ['artist', 'Primary artist'],
                    ...(hasReleaseYear ? [['releaseYear', 'Album release year'] as const] : []),
                    ...(genreCount ? [['genre', 'Artist genre'] as const] : [])]}
                  onChange={(pitch) => recent ? setRecentSettings({ ...recentSettings, pitch }) : setTopPitch(pitch)} />
                <Select label="Rhythm" value={settings.rhythm}
                  options={[...(recent ? [['gaps', 'Listening gaps'] as const] : []), ['even', 'Equal spacing'], ['duration', 'Track duration']]}
                  onChange={(rhythm) => recent ? setRecentSettings({ ...recentSettings, rhythm }) : setTopRhythm(rhythm)} />
                <Select label="Notes per song" value={String(settings.noteCount)}
                  options={[['1', 'One note'], ['2', 'Two notes'], ['3', 'Three notes'], ['4', 'Four notes']]}
                  onChange={(noteCount) => setRecentSettings({ ...recentSettings, noteCount: Number(noteCount) as NoteCount })} />
                <div className="bottom-controls">
                  <label className="tempo"><span>Tempo <output>{settings.tempo} BPM</output></span>
                    <input aria-label="Tempo" type="range" min="56" max="200" value={settings.tempo} onChange={(event) => setRecentSettings({ ...recentSettings, tempo: Number(event.target.value) })} />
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
              <div className="panel-heading"><h2 id="tracks-heading">Songs</h2>{!recent && <span className="track-count">{tracks.length} tracks</span>}</div>
              <Select label="Listening view" value={range} options={ranges} onChange={(next) => void loadTracks(next)} disabled={loading} />
              {loading && <p role="status" className="list-caption">Loading Spotify tracks…</p>}
              {error && <p role="alert" className="error">{error}</p>}
              {!tracks.length && <p className="list-caption">No tracks found in this view.</p>}
              <ol className="track-list" ref={trackList} tabIndex={0} aria-label={recent ? 'Recently played songs' : 'Ranked top songs'} aria-busy={loading}>
                {loading ? Array.from({ length: 6 }, (_, index) => (
                  <li className="track-row skeleton-row" key={index} aria-hidden="true">
                    <span className="skeleton skeleton-index" />
                    <span className="skeleton skeleton-cover" />
                    <span className="skeleton-copy"><i className="skeleton" /><i className="skeleton short" /></span>
                    <span className="skeleton skeleton-detail" />
                  </li>
                )) : tracks.map((track, index) => {
                  const playbackIndex = playbackIndexes.get(track.id) ?? index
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
              <div className="methods-links">
                <button className="text-button methods-link" onClick={() => navigate('methods')} disabled={loading}>Methods <ArrowRight size={17} /></button>
                <button className="text-button methods-link" onClick={() => navigate('conclusions')} disabled={loading}>Conclusions <ArrowRight size={17} /></button>
              </div>
            </section>
          </div>
        </main>
      )}
    </div>
  )
}

type VisualizationProps = {
  tracks: ListeningTrack[]
  orderedTracks: ListeningTrack[]
  activeNote: number | null
  previewTrackId: string | null
  onPreview: (track: ListeningTrack) => void
  onStopPreview: (trackId: string) => void
  onHoverTrack: (trackId: string | null) => void
}

function ReleaseYears({ tracks, orderedTracks, activeNote, onPreview, onStopPreview, onHoverTrack }: VisualizationProps) {
  if (!tracks.length) return <p className="list-caption">No songs to plot.</p>

  const years = tracks.flatMap(({ releaseYear }) => releaseYear === undefined ? [] : [releaseYear])
  const hasUnknown = years.length < tracks.length
  const firstYear = Math.min(...years)
  const lastYear = Math.max(...years)
  const knownHeight = hasUnknown ? 78 : 100
  const yearPosition = (year?: number) => {
    if (year === undefined) return years.length ? 94 : 50
    if (firstYear === lastYear) return knownHeight / 2
    return (lastYear - year) / (lastYear - firstYear) * knownHeight
  }
  const rankPosition = (rank: number) => (rank - 1) / Math.max(1, tracks.length - 1) * 100
  const yearTicks = years.length ? [...new Set([firstYear, Math.round((firstYear + lastYear) / 2), lastYear])] : []
  const rankTicks = [...new Set([1, Math.ceil(tracks.length / 2), tracks.length])]
  const activeTrackId = activeNote === null ? null : orderedTracks[activeNote]?.id

  return (
    <figure className="rank-year-chart" aria-label="Top songs with Spotify rank on the horizontal axis and release year on the vertical axis">
      <div className="rank-year-y-label">Release year</div>
      <div className="rank-year-plot">
        {yearTicks.map((year) => (
          <div className="rank-gridline" key={year} style={{ top: yearPosition(year) + '%' }} aria-hidden="true"><span>{year}</span></div>
        ))}
        {hasUnknown && <div className="rank-gridline" style={{ top: yearPosition() + '%' }} aria-hidden="true"><span>Unknown</span></div>}
        {tracks.map((song, index) => (
          <button key={song.id} type="button"
            className={'year-dot' + (index < 4 ? ' tooltip-left' : index >= tracks.length - 4 ? ' tooltip-right' : '') + (song.id === activeTrackId ? ' active' : '')}
            style={{ left: rankPosition(index + 1) + '%', top: yearPosition(song.releaseYear) + '%', width: Math.min(100 / tracks.length, 8) + '%' }}
            aria-current={song.id === activeTrackId ? 'true' : undefined}
            aria-label={`Rank ${index + 1}: ${song.name} by ${song.artists.join(', ')}, ${song.releaseYear ?? 'unknown release year'}`}
            data-tooltip={`#${index + 1} · ${song.name} · ${song.artists.join(', ')} · ${song.releaseYear ?? 'Unknown year'}`}
            onMouseEnter={() => { onHoverTrack(song.id); onPreview(song) }}
            onMouseLeave={() => { onHoverTrack(null); onStopPreview(song.id) }}
            onFocus={() => { onHoverTrack(song.id); onPreview(song) }}
            onBlur={() => { onHoverTrack(null); onStopPreview(song.id) }}
            onClick={() => onPreview(song)}
          />
        ))}
        <div className="rank-year-ticks" aria-hidden="true">
          {rankTicks.map((rank) => <span key={rank} style={{ left: rankPosition(rank) + '%' }}>{rank}</span>)}
        </div>
      </div>
      <figcaption>Spotify rank</figcaption>
    </figure>
  )
}

function ListeningClock({ tracks, orderedTracks, activeNote, previewTrackId, onPreview, onStopPreview, onHoverTrack }: VisualizationProps) {
  const width = 360
  const center = width / 2
  const dated = tracks.map((track) => Date.parse(track.playedAt ?? '')).filter(Number.isFinite)
  const dayKeys = [...new Set(dated.map((date) => localDayKey(new Date(date))))].sort()
  const dateIndex = new Map(dayKeys.map((day, index) => [day, index]))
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

  const activeTrackId = activeNote === null ? null : orderedTracks[activeNote]?.id
  const activePoint = points[tracks.findIndex((track) => track.id === activeTrackId)]
  const hourAngle = activePoint ? Math.atan2(activePoint.y - center, activePoint.x - center) : 0
  const activeDate = activePoint?.date
  const minuteAngle = activeDate
    ? (activeDate.getMinutes() + activeDate.getSeconds() / 60) / 60 * Math.PI * 2 - Math.PI / 2
    : 0

  return (
    <>
      {!hasTimestamps && <div className="clock-meta"><strong>{tracks.length} tracks</strong><span>Arranged by rank</span></div>}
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
          {activePoint && <line className="clock-hand clock-hand-hour" x1={center} y1={center}
            x2={center + Math.cos(hourAngle) * 45} y2={center + Math.sin(hourAngle) * 45} />}
          {activeDate && <line className="clock-hand clock-hand-minute" x1={center} y1={center}
            x2={center + Math.cos(minuteAngle) * 62} y2={center + Math.sin(minuteAngle) * 62} />}
          {tracks.map((track, index) => {
            const { x, y } = points[index]
            const date = points[index].date
            const period = date ? (date.getHours() < 12 ? 'am' : 'pm') : 'untimed'
            const active = track.id === activeTrackId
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
                  <title>{`${track.name} · ${date ? timeFormat.format(date) : 'Rank ' + (index + 1)}`}</title>
                </circle>
                <circle className={'clock-point period-' + period + (active || previewTrackId === track.id ? ' clock-point-active' : '')}
                  cx={x} cy={y} r="6" pointerEvents="none" />
              </g>
            )
          })}
          <circle className="clock-hand-pin" cx={center} cy={center} r="4" />
        </svg>
      </div>
      {hasTimestamps && <div className="clock-legend" aria-label="Play time color legend">
        <span><i className="period-am" />AM</span><span><i className="period-pm" />PM</span>
        {points.some(({ date }) => !date) && <span><i className="period-untimed" />Time unavailable</span>}
      </div>}
    </>
  )
}

function spreadClockPoints(targets: { angle: number; radius: number; date: Date | null }[], center: number) {
  const points: { x: number; y: number; date: Date | null }[] = []
  const offsets = [0, -16, 16, -32, 32, -48, 48, -64, 64]

  for (const { angle, radius, date } of targets) {
    // Resolve collisions radially so the clock angle always reads the actual time.
    let best = { x: center, y: center, date }
    let bestClearance = -1
    for (const offset of offsets) {
      const r = radius + offset
      if (r < 48 || r > 132) continue
      const x = center + Math.cos(angle) * r
      const y = center + Math.sin(angle) * r
      const clearance = Math.min(...points.map((point) => Math.hypot(point.x - x, point.y - y)))
      if (clearance > bestClearance) {
        best = { x, y, date }
        bestClearance = clearance
      }
      if (clearance >= 17) break
    }
    points.push(best)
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

function AnimatedWelcomeTitle({ heading }: { heading: React.Ref<HTMLHeadingElement> }) {
  const [isDrawing, setIsDrawing] = useState(false)

  useEffect(() => {
    let cancelled = false
    let animationFrame: number | undefined

    document.fonts.ready.then(() => {
      if (cancelled) return
      animationFrame = requestAnimationFrame(() => setIsDrawing(true))
    })

    return () => {
      cancelled = true
      if (animationFrame !== undefined) cancelAnimationFrame(animationFrame)
    }
  }, [])

  return (
    <h1 className={'welcome-title' + (isDrawing ? ' is-drawing' : '')} ref={heading} tabIndex={-1} aria-label="Spotify Sonification">
      <svg viewBox="0 0 900 160" aria-hidden="true" focusable="false">
        <text x="4" y="112">spotify sonification</text>
      </svg>
    </h1>
  )
}

function Methods({ heading }: { heading: React.Ref<HTMLHeadingElement> }) {
  return (
    <main className="methods">
      <h1 className="page-title" ref={heading} tabIndex={-1}>Methods</h1>
      <section className="panel">
        <h2>Project challenge</h2>
        <p>This app asks how translating personal Spotify metadata into pitch and rhythm can make listening patterns perceptible, and what that representation leaves out. It is meant to reveal dense listening sessions, long pauses, and changes in the release years and rankings of top songs across different time ranges.</p>
      </section>
      <section className="panel">
        <h2>How to use the app</h2>
        <ol>
          <li>Choose the sample snapshot or connect a Spotify account, then select a listening view.</li>
          <li>Play the full sequence or hover or focus a song to hear it individually.</li>
          <li>Change one control at a time and replay the same data. Equal spacing provides a baseline for comparing the data-driven rhythms.</li>
          <li>Use one, two, three, and four notes per song to hear what each added data dimension contributes.</li>
        </ol>
      </section>
      <section className="panel">
        <h2>From listening data to sound</h2>
        <p>Each play or ranked song becomes a selectable one- to four-note motif with a bass note underneath. Notes are added in a fixed data order: the selected pitch root, track duration, release year relative to the newest release in the view, and primary artist. Scale-degree movement keeps the sequence in the selected key.</p>
        <dl>
          <dt>Notes per song</dt><dd>Choose how much of the motif to hear. One note plays only the selected pitch root; two adds duration; three adds release year; and four adds primary artist.</dd>
          <dt>Pitch and key</dt><dd>Map time of day, Spotify rank, primary artist, release year, or artist genre to the root note. Values are placed across a diatonic range so differences remain audible while every note stays in the selected major or natural minor scale.</dd>
          <dt>Playback order</dt><dd>Choose how songs are sequenced without changing their positions in the visualization. Songs missing a value for the selected order play last.</dd>
          <dt>Rhythm and tempo</dt><dd>Phrase spacing can be equal, based on the previous track’s duration, or based on compressed time differences between recent plays. Each selected note stretches to fill its share of that spacing. Tempo ranges from 56 to 200 BPM.</dd>
          <dt>Sound</dt><dd>The browser synthesizes every motif with a consistent sine-wave voice and a quieter bass note one octave below the root. Keeping one timbre makes changes in pitch, rhythm, and note count easier to compare.</dd>
        </dl>
      </section>
      <section className="panel">
        <h2>Course connection</h2>
        <p>The project makes the course’s levels of representation tangible: listening becomes platform metadata, metadata becomes visual position and synthesized sound, and each transformation reveals some relationships while hiding others. It also connects sonification design to course discussions of streaming, filtering, surveillance, and the limits of musical datasets.</p>
      </section>
      <section className="panel">
        <h2>Sources and credits</h2>
        <p>The sample is a personal Spotify snapshot captured on December 8, 2026. The app was built with React, TypeScript, Vite, Lucide icons, the WindSong typeface, the Web Audio API, and assistance from OpenAI Codex.</p>
        <ul>
          <li><a href="https://developer.spotify.com/documentation/web-api/reference/get-recently-played">Spotify Recently Played Tracks</a></li>
          <li><a href="https://developer.spotify.com/documentation/web-api/reference/get-users-top-artists-and-tracks">Spotify Top Items</a></li>
          <li><a href="https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API">MDN Web Audio API</a></li>
          <li><a href="https://react.dev/">React</a>, <a href="https://www.typescriptlang.org/">TypeScript</a>, <a href="https://vite.dev/">Vite</a>, and <a href="https://lucide.dev/">Lucide</a></li>
          <li><a href="https://medium.com/@astromattrusso/sonification-101-how-to-convert-data-into-music-with-python-71a6dd67751c">Matt Russo’s Sonification 101</a></li>
        </ul>
      </section>
    </main>
  )
}

function Conclusions({ heading }: { heading: React.Ref<HTMLHeadingElement> }) {
  return (
    <main className="methods">
      <h1 className="page-title" ref={heading} tabIndex={-1}>Conclusions</h1>
      <section className="panel">
        <h2>Assessment and findings</h2>
        <p>The controls provide built-in comparisons. Equal spacing isolates the melodic mapping; switching to listening gaps tests whether temporal clusters remain audible. Reducing the sequence to one note establishes a root-pitch baseline, while adding notes tests whether duration, release year, and artist provide distinguishable information without obscuring that root.</p>
        <p>In the sample snapshot, 50 recent plays span about 83 hours. Thirty-seven consecutive gaps are under five minutes, while ten exceed an hour, including one gap longer than 29 hours. The listening-gap rhythm therefore separates compact sessions from breaks much more clearly than equal spacing.</p>
        <p>The release-year views show that the selected time range changes the apparent listening profile. Twenty-seven of the 50 recent plays are releases from 2024–2026. In the six-month top songs, 31 of 50 are from 2026, while the one-year view is led by 2024 releases. The app can reveal these differences, but it cannot explain why they occurred.</p>
      </section>
      <section className="panel">
        <h2>Limits and ethics</h2>
        <p>Spotify top songs are rankings, not play counts, and they do not include timestamps or listening contexts. Recently played supplies only a limited window. Release year refers to the listed album or single rather than necessarily the original recording, and missing metadata can remove a mapping or place a track at a middle value.</p>
        <p>The interface transforms a platform’s partial record into another representation. Normalization, ordering, scale choice, and compression make patterns audible but also simplify them. A repeated song could reflect preference, a shared speaker, a playlist, or an accidental loop; none of those explanations can be established from the metadata alone.</p>
        <p>Listening histories are personal behavioral data. The app requests only Spotify’s recently played and top-items permissions, processes the returned data in the browser, and does not treat the resulting profile as a complete account of a listener’s identity or taste.</p>
      </section>
    </main>
  )
}
