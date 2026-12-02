import { useEffect, useMemo, useRef, useState } from 'react'
import { BarChart3, ChevronDown, CircleHelp, Clock3, ExternalLink, Headphones, Pause, Play, RefreshCw, Settings2, ShieldCheck, Sparkles, Volume2, X } from 'lucide-react'
import { demoTracks } from './demoData'
import { playSonification, type SonificationRun } from './sonifier'
import { beginSpotifyLogin, disconnectSpotify, fetchRecentlyPlayed, finishSpotifyLogin, getRedirectUri, hasSpotifySession } from './spotify'
import type { ListeningTrack, SonificationSettings } from './types'

const CLIENT_ID_KEY = 'listening-rendered-client-id'

const formatDuration = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`
const formatTime = (value: string) => new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(value))
const compactSpan = (newest: string, oldest: string) => {
  const hours = Math.max(1, Math.round((new Date(newest).getTime() - new Date(oldest).getTime()) / 3_600_000))
  return hours < 24 ? `${hours} hours` : `${Math.round(hours / 24)} days`
}

export default function App() {
  const [tracks, setTracks] = useState<ListeningTrack[]>(demoTracks)
  const [mode, setMode] = useState<'demo' | 'spotify'>('demo')
  const [clientId, setClientId] = useState(() => localStorage.getItem(CLIENT_ID_KEY) ?? '')
  const [setupOpen, setSetupOpen] = useState(false)
  const [isConnected, setIsConnected] = useState(hasSpotifySession)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [playing, setPlaying] = useState(false)
  const [activeTrack, setActiveTrack] = useState<number | null>(null)
  const runRef = useRef<SonificationRun | null>(null)
  const authHandledRef = useRef(false)
  const [settings, setSettings] = useState<SonificationSettings>({ pitch: 'time', rhythm: 'gaps', timbre: 'context', tempo: 112, octave: 3 })

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('code')) return
    if (authHandledRef.current) return
    authHandledRef.current = true
    if (!clientId) { setSetupOpen(true); setError('Enter the same Client ID used to start this Spotify login.'); return }
    setLoading(true)
    finishSpotifyLogin(clientId)
      .then(() => { setIsConnected(true); return loadSpotify(clientId) })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const stats = useMemo(() => {
    const artists = new Set(tracks.flatMap((track) => track.artists))
    const counts = new Map<string, number>()
    tracks.forEach((track) => counts.set(track.name, (counts.get(track.name) ?? 0) + 1))
    const repeats = [...counts.values()].reduce((sum, count) => sum + Math.max(0, count - 1), 0)
    return { artists: artists.size, repeats, span: compactSpan(tracks[0].playedAt, tracks.at(-1)!.playedAt) }
  }, [tracks])

  async function loadSpotify(id = clientId) {
    setLoading(true); setError('')
    try {
      const recent = await fetchRecentlyPlayed(id)
      if (!recent.length) throw new Error('Spotify returned no recent tracks.')
      setTracks(recent); setMode('spotify'); setIsConnected(true)
    } catch (err) { setError(err instanceof Error ? err.message : 'Something went wrong.') }
    finally { setLoading(false) }
  }

  function saveAndConnect() {
    const value = clientId.trim()
    if (!value) { setError('A Spotify Client ID is required.'); return }
    localStorage.setItem(CLIENT_ID_KEY, value)
    void beginSpotifyLogin(value)
  }

  function togglePlayback() {
    if (playing) { runRef.current?.stop(); runRef.current = null; setPlaying(false); setActiveTrack(null); return }
    setPlaying(true)
    runRef.current = playSonification(tracks, settings, setActiveTrack, () => { setPlaying(false); setActiveTrack(null); runRef.current = null })
  }

  function useDemo() {
    runRef.current?.stop(); setTracks(demoTracks); setMode('demo'); setSetupOpen(false); setError('')
  }

  function disconnect() {
    disconnectSpotify(); setIsConnected(false); useDemo()
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="#top" aria-label="Listening, Rendered home"><span className="brand-mark"><Volume2 size={17}/></span>Listening, Rendered</a>
        <nav><a href="#method">Method</a><a href="#limits">What’s missing</a><button className="quiet-button" onClick={() => setSetupOpen(true)}><Settings2 size={16}/> Spotify setup</button></nav>
      </header>

      <main id="top">
        <section className="hero">
          <div className="eyebrow"><span className="live-dot"/> An audible data portrait</div>
          <h1>Hear what Spotify<br/><span>remembers.</span></h1>
          <p className="hero-copy">Fifty recent plays become fifty synthesized notes. Change the mappings to hear how the same listening history can tell different stories.</p>
          <div className="hero-actions">
            <button className="primary-button" onClick={togglePlayback}>{playing ? <Pause size={18} fill="currentColor"/> : <Play size={18} fill="currentColor"/>}{playing ? 'Stop sonification' : 'Play sonification'}</button>
            {mode === 'demo' ? <button className="secondary-button" onClick={() => setSetupOpen(true)}><Headphones size={18}/>Use my Spotify data</button> : <button className="secondary-button" onClick={() => loadSpotify()} disabled={loading}><RefreshCw size={18} className={loading ? 'spin' : ''}/>Refresh data</button>}
          </div>
          <p className="mode-note"><span className={mode === 'spotify' ? 'source spotify' : 'source'}>{mode === 'spotify' ? 'Live Spotify data' : 'Demo data'}</span>{mode === 'demo' ? 'Connect Spotify when you’re ready. The demo is fully interactive.' : 'Only the 50 most recent plays are loaded into this browser.'}</p>
        </section>

        <section className="instrument" aria-label="Sonification instrument">
          <div className="instrument-heading">
            <div><p className="section-label">Your listening window</p><h2>{tracks.length} plays across {stats.span}</h2></div>
            <div className="play-status">{playing ? <><span className="equalizer"><i/><i/><i/><i/></span>Playing track {activeTrack === null ? '…' : tracks.length - activeTrack}</> : <><span className="idle-ring"/>Ready to play</>}</div>
          </div>

          <div className="timeline" aria-label="Fifty recent tracks, ordered newest to oldest">
            {[...tracks].reverse().map((track, chronologicalIndex) => {
              const originalIndex = tracks.length - 1 - chronologicalIndex
              const hour = new Date(track.playedAt).getHours()
              const height = 24 + ((track.durationMs / 1000) % 55)
              return <button key={track.id} className={`note-bar ${activeTrack === originalIndex ? 'active' : ''}`} style={{ height, '--shade': String(18 + Math.round(hour / 24 * 55)) } as React.CSSProperties} title={`${track.name} — ${track.artists.join(', ')}`} onClick={() => setActiveTrack(originalIndex)} aria-label={`${track.name} by ${track.artists.join(', ')}`}/>
            })}
          </div>
          <div className="timeline-axis"><span>Older</span><span>Playback order</span><span>Newer</span></div>

          <div className="controls-grid">
            <Control label="Pitch represents" value={settings.pitch} onChange={(pitch) => setSettings({...settings, pitch: pitch as SonificationSettings['pitch']})} options={[['time','Time of day'],['duration','Track duration'],['artist','Primary artist']]}/>
            <Control label="Rhythm represents" value={settings.rhythm} onChange={(rhythm) => setSettings({...settings, rhythm: rhythm as SonificationSettings['rhythm']})} options={[['gaps','Listening gaps'],['even','Equal spacing']]}/>
            <Control label="Timbre represents" value={settings.timbre} onChange={(timbre) => setSettings({...settings, timbre: timbre as SonificationSettings['timbre']})} options={[['context','Playback context'],['single','One neutral voice']]}/>
            <label className="range-control"><span>Tempo <b>{settings.tempo} BPM</b></span><input type="range" min="72" max="180" value={settings.tempo} onChange={(event) => setSettings({...settings, tempo: Number(event.target.value)})}/></label>
          </div>
          <div className="mapping-note"><Sparkles size={17}/><p><strong>Current reading:</strong> {mappingDescription(settings)}</p></div>
        </section>

        <section className="stats-row">
          <Stat icon={<Clock3/>} value={tracks.length} label="recent plays"/>
          <Stat icon={<Headphones/>} value={stats.artists} label="distinct artists"/>
          <Stat icon={<RefreshCw/>} value={stats.repeats} label="repeat listens"/>
          <Stat icon={<BarChart3/>} value={stats.span} label="captured window"/>
        </section>

        <section className="recent-section">
          <div className="section-intro"><div><p className="section-label">The source data</p><h2>Recent listening, translated</h2></div><p>Each row is one play and one note. Spotify provides the facts at left; the sound mapping at right is our interpretation.</p></div>
          <div className="track-list">
            {tracks.slice(0, 8).map((track, index) => <div className={`track-row ${activeTrack === index ? 'current' : ''}`} key={track.id}>
              <div className="track-index">{String(index + 1).padStart(2,'0')}</div>
              <div className="cover">{track.image ? <img src={track.image} alt=""/> : <Volume2 size={17}/>}</div>
              <div className="track-title"><strong>{track.name}</strong><span>{track.artists.join(', ')}</span></div>
              <div className="track-meta"><span>{formatTime(track.playedAt)}</span><span>{formatDuration(track.durationMs)}</span><span className="context-pill">{track.context}</span></div>
              <div className="note-name">{noteLabel(track, tracks, settings)}</div>
            </div>)}
          </div>
          <p className="list-footnote">Showing 8 of {tracks.length} plays. The full set is included in the sonification.</p>
        </section>

        <section className="method-section" id="method">
          <div className="section-intro"><div><p className="section-label">Method</p><h2>Data becomes sound through choices.</h2></div><p>A sonification is not the data itself. Every scale, compression, and instrument makes some patterns clearer while pushing others into the background.</p></div>
          <div className="method-grid">
            <Method number="01" title="Collect" body="Request the 50 most recent tracks, their timestamps, durations, artists, and playback contexts from Spotify."/>
            <Method number="02" title="Normalize" body="Fit unlike values—minutes, clock times, and names—onto a shared seven-note scale and a short timeline."/>
            <Method number="03" title="Synthesize" body="Generate one new sound per play in the browser. No Spotify audio is copied, modified, or replayed."/>
            <Method number="04" title="Compare" body="Change one mapping at a time and listen for clusters, repetition, long gaps, and shifts in routine."/>
          </div>
        </section>

        <section className="limits-section" id="limits">
          <div className="limits-copy"><p className="section-label light">The limits of representation</p><h2>The data knows <em>what</em> played.<br/>It doesn’t know <em>why.</em></h2><p>Spotify’s history can make behavior legible, but it cannot recover the lived circumstances behind a stream. A repeated track might signal obsession, background noise, a shared room, a sleep timer, or an accidental loop.</p></div>
          <div className="limits-table">
            <div className="limit-column"><h3><ShieldCheck size={18}/>Made available</h3><ul><li>Track and album</li><li>Artist credits</li><li>Playback timestamp</li><li>Track duration</li><li>Playback context type</li></ul></div>
            <div className="limit-column missing"><h3><CircleHelp size={18}/>Still hidden</h3><ul><li>Reason for listening</li><li>Emotion or attention</li><li>Who chose the music</li><li>Physical surroundings</li><li>Personal meaning</li></ul></div>
          </div>
        </section>

        <section className="sources"><div><p className="section-label">Sources & credit</p><h2>Built transparently.</h2></div><p>Data is retrieved through the Spotify Web API and transformed with the browser’s Web Audio API. The approach is informed by Matt Russo’s “Sonification 101” and class discussions of streaming, surveillance, and levels of representation. Spotify is a trademark of Spotify AB; this independent student project is not endorsed by Spotify.</p><div className="source-links"><a href="https://developer.spotify.com/documentation/web-api/reference/get-recently-played" target="_blank">Spotify API reference <ExternalLink size={14}/></a><a href="https://medium.com/@astromattrusso/sonification-101-how-to-convert-data-into-music-with-python-71a6dd67751c" target="_blank">Sonification 101 <ExternalLink size={14}/></a></div></section>
      </main>
      <footer><span>Listening, Rendered</span><span>Music & Data · Final Project</span></footer>

      {setupOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSetupOpen(false) }}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="setup-title">
        <button className="modal-close" onClick={() => setSetupOpen(false)} aria-label="Close"><X/></button>
        <div className="modal-icon"><Headphones/></div><p className="section-label">Spotify connection</p><h2 id="setup-title">Use your listening history</h2><p>Create or open an app in the Spotify Developer Dashboard, then add this exact redirect URI:</p>
        <div className="redirect-box"><code>{getRedirectUri()}</code><button onClick={() => navigator.clipboard.writeText(getRedirectUri())}>Copy</button></div>
        <label className="text-field"><span>Spotify Client ID</span><input value={clientId} onChange={(event) => setClientId(event.target.value)} placeholder="Paste your Client ID" autoComplete="off"/></label>
        {error && <p className="error-message">{error}</p>}
        <button className="primary-button full" onClick={saveAndConnect} disabled={loading}>{loading ? 'Connecting…' : 'Connect Spotify'}</button>
        <div className="modal-divider"><span>or</span></div><button className="secondary-button full" onClick={useDemo}>Continue with demo data</button>
        {isConnected && <button className="disconnect-button" onClick={disconnect}>Disconnect saved Spotify session</button>}
        <p className="privacy-note"><ShieldCheck size={15}/>Your Client ID and login token stay in this browser. No listening data is sent to another server.</p>
      </div></div>}
    </div>
  )
}

function Control({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: [string,string][] }) {
  return <label className="select-control"><span>{label}</span><div><select value={value} onChange={(event) => onChange(event.target.value)}>{options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select><ChevronDown size={15}/></div></label>
}

function Stat({ icon, value, label }: { icon: React.ReactNode; value: string | number; label: string }) { return <div className="stat"><span className="stat-icon">{icon}</span><strong>{value}</strong><span>{label}</span></div> }
function Method({ number, title, body }: { number: string; title: string; body: string }) { return <article className="method-card"><span>{number}</span><h3>{title}</h3><p>{body}</p></article> }

function mappingDescription(settings: SonificationSettings) {
  const pitch = settings.pitch === 'time' ? 'Later times sound higher' : settings.pitch === 'duration' ? 'Longer tracks sound higher' : 'Each primary artist receives a pitch region'
  const rhythm = settings.rhythm === 'gaps' ? 'real pauses are compressed into rhythmic space' : 'every play receives equal time'
  const timbre = settings.timbre === 'context' ? 'different contexts use different wave shapes' : 'one sine voice removes context'
  return `${pitch}; ${rhythm}; ${timbre}.`
}

function noteLabel(track: ListeningTrack, tracks: ListeningTrack[], settings: SonificationSettings) {
  const values = settings.pitch === 'time' ? tracks.map(t => new Date(t.playedAt).getHours() * 60 + new Date(t.playedAt).getMinutes()) : settings.pitch === 'duration' ? tracks.map(t => t.durationMs) : [...new Set(tracks.map(t => t.artists[0]))].sort().map((_, i) => i)
  const raw = settings.pitch === 'time' ? new Date(track.playedAt).getHours() * 60 + new Date(track.playedAt).getMinutes() : settings.pitch === 'duration' ? track.durationMs : [...new Set(tracks.map(t => t.artists[0]))].sort().indexOf(track.artists[0])
  const normalized = (raw - Math.min(...values)) / Math.max(1, Math.max(...values) - Math.min(...values))
  return ['C','D','E♭','F','G','A','B♭'][Math.round(normalized * 13) % 7] + (settings.octave + Math.floor(normalized * 2))
}
