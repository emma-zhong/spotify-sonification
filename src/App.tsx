import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, Download, Music2, Play, Square } from 'lucide-react'
import { demoTopTracks, demoTracks } from './demoData'
import { getMidi, playSonification, playTrackPhrase, type SonificationRun } from './sonifier'
import { pitchNames, staffPitch } from './staff'
import { orderTracks, type PlaybackOrder } from './playbackOrder'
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
  const [recentOrder, setRecentOrder] = useState<PlaybackOrder>('oldest')
  const [topOrder, setTopOrder] = useState<PlaybackOrder>('rank')

  const recent = range === 'recent'
  const Visualization = recent ? ListeningClock : ReleaseYears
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
  const orderOptions: [PlaybackOrder, string][] = recent
    ? [['oldest', 'Oldest play first'], ['newest', 'Newest play first'], ['time', 'Time of day played']]
    : [['rank', 'Highest rank first']]
  if (hasReleaseYear) orderOptions.push(['releaseYear', 'Earliest release year first'])
  orderOptions.push(['shortest', 'Shortest track first'], ['longest', 'Longest track first'])
  const selectedOrder = recent ? recentOrder : topOrder
  const order = orderOptions.some(([value]) => value === selectedOrder) ? selectedOrder : orderOptions[0][0]
  const orderedTracks = useMemo(() => orderTracks(tracks, order, recent), [tracks, order, recent])
  const playbackIndexes = useMemo(() => new Map(orderedTracks.map((track, index) => [track.id, index])), [orderedTracks])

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

  async function exportSpotifySample() {
    stopPlayback()
    setError('')
    setLoading(true)
    try {
      const sampleData: Record<TrackRange, ListeningTrack[]> = {
        recent: [], short_term: [], medium_term: [], long_term: [],
      }
      for (const [sampleRange] of ranges) {
        sampleData[sampleRange] = await fetchSpotifyTracks(sampleRange)
      }
      const exportedAt = new Date().toISOString()
      const blob = new Blob([JSON.stringify({ exportedAt, ...sampleData }, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `spotify-sample-data-${exportedAt.slice(0, 10)}.json`
      document.body.append(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not export Spotify sample data.')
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
          <h1 ref={heading} tabIndex={-1}>Spotify Data Sonification</h1>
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
        <button className="text-button" onClick={() => navigate(screen === 'methods' ? 'workspace' : 'welcome')} disabled={loading}>
          <ArrowLeft size={17} />{screen === 'methods' ? 'Back to sonification' : 'Change data source'}
        </button>
        <div className="page-header-actions">
          {source === 'spotify' && connected && screen === 'workspace' && (
            <button className="text-button export-button" onClick={() => void exportSpotifySample()} disabled={loading}>
              <Download size={16} />{loading ? 'Exporting…' : 'Export sample JSON'}
            </button>
          )}
          <span className="source-label">{source === 'sample' ? 'Sample data' : 'Spotify data'}</span>
        </div>
      </header>
      {screen === 'methods' ? <Methods heading={heading} /> : (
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
                return recent ? 'Hover or focus a circle to hear its phrase. The angle shows local play time.' : 'Hover or focus a dot to hear its phrase. Years refer to the listed album or single.'
              })()}</p>

              <fieldset className="controls" disabled={playing || loading}>
                <Select label="Playback order" value={order} options={orderOptions}
                  onChange={(next) => {
                    stopPlayback()
                    if (recent) setRecentOrder(next)
                    else setTopOrder(next)
                  }} />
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
              <div className="panel-heading"><h2 id="tracks-heading">Songs</h2>{!recent && <span className="track-count">{tracks.length} tracks</span>}</div>
              <Select label="Listening view" value={range} options={ranges} onChange={(next) => void loadTracks(next)} disabled={loading} />
              <p className="list-caption">{recent
                ? 'Listed from most recent to oldest.'
                : 'Listed by Spotify rank. This view has no play timestamps or contexts.'}</p>
              {loading && <p role="status" className="list-caption">Loading Spotify tracks…</p>}
              {error && <p role="alert" className="error">{error}</p>}
              {!tracks.length && <p className="list-caption">No tracks found in this view.</p>}
              <ol className="track-list" ref={trackList} tabIndex={0} aria-label={recent ? 'Recently played songs' : 'Ranked top songs'} aria-busy={loading}>
                {tracks.map((track, index) => {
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
              <button className="text-button methods-link" onClick={() => navigate('methods')} disabled={loading}>Methods &amp; Conclusions <ArrowRight size={17} /></button>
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
            className={'year-dot' + (song.id === activeTrackId ? ' active' : '')}
            style={{ left: rankPosition(index + 1) + '%', top: yearPosition(song.releaseYear) + '%', width: Math.min(100 / tracks.length, 8) + '%' }}
            aria-current={song.id === activeTrackId ? 'true' : undefined}
            aria-label={`Rank ${index + 1}: ${song.name} by ${song.artists.join(', ')}, ${song.releaseYear ?? 'unknown release year'}`}
            title={`#${index + 1} · ${song.name} · ${song.releaseYear ?? 'Unknown year'}`}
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
      <div className="clock-meta">{!hasTimestamps && <strong>{tracks.length} tracks</strong>}<span>{hasTimestamps ? 'Local play time' : 'Arranged by rank'}</span></div>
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

function Methods({ heading }: { heading: React.Ref<HTMLHeadingElement> }) {
  return (
    <main className="methods">
      <h1 className="page-title" ref={heading} tabIndex={-1}>Methods &amp; Conclusions</h1>
      <section className="panel">
        <h2>From listening data to sound</h2>
        <p>Each play or ranked song becomes a four-note motif, with a bass note underneath. Its root follows the selected pitch mapping, while a stable pattern based on the song and artist makes repeat plays recognizable. The app synthesizes this audio in the browser.</p>
        <dl>
          <dt>Pitch and key</dt><dd>Map listening data to a note in the selected scale. Newer album releases sound higher in the release-year mapping. In the genre mapping, labels are assigned pitches in alphabetical order.</dd>
          <dt>Playback order</dt><dd>Choose how songs are sequenced without changing their positions in the visualization. Songs missing a value for the selected order play last.</dd>
          <dt>Rhythm and tempo</dt><dd>Phrase spacing follows the selected rhythm: even spacing, pauses based on the previous track’s duration, or compressed time differences between consecutive songs in the chosen order. Tempo sets the sequence speed.</dd>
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
