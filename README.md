# Spotify Sonification

An interactive sonification of a Spotify listener's recent plays and top songs. Explore a listening clock, hover a track to hear its short synthesized phrase, or play the full sequence. Change the pitch, rhythm, and timbre mappings to hear how different choices change what stands out.

## Run locally

```bash
npm install
npm run dev
```

Open the local URL Vite prints, usually `http://localhost:5173/`, to try the demo. To enable Spotify sign-in, configure one Spotify developer app for the deployment:

1. Create an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Register each local URL you use (for example, both `http://localhost:5173/` and `http://127.0.0.1:5173/`) and your exact deployed HTTPS URL with a trailing slash (for example, `https://your-project.vercel.app/`) as redirect URIs. The URL must match the browser address, including the host and trailing slash. Register each preview domain separately if you want Spotify sign-in there. [Spotify redirect URI rules](https://developer.spotify.com/documentation/web-api/concepts/redirect_uri)
3. For local development, copy `.env.example` to `.env.local`, set `VITE_SPOTIFY_CLIENT_ID` to the app's public Client ID, and restart Vite. In Vercel, set the same variable under **Settings → Environment Variables** and redeploy so Vite includes it in the build. Keep your Spotify Client Secret out of client-side configuration.
4. If your Spotify app uses Development Mode, add your testers to its user allowlist. [Spotify quota modes](https://developer.spotify.com/documentation/web-api/concepts/quota-modes)

Visitors click **Connect Spotify** and approve the `user-read-recently-played` and `user-top-read` permissions in a Spotify popup. They can also choose **Use sample data** to try all four views without signing in.

In the workspace, select **Recently played** or **Top songs** for roughly four weeks, six months, or one year. Recently played defaults to oldest play first. Top songs defaults to Spotify rank order with equal spacing. Use **Playback order** to change the sequence. The sample uses a static personal Spotify snapshot captured on December 8, 2026. Open **Methods & Conclusions** to read how the app maps the data to sound.

## Sonification mappings

- One play or ranked track = a four-note phrase with a bass note. The first note is the selected pitch root; the next three encode track duration, exact release year relative to the newest release in the view, and primary artist. Every note stays in the selected major or minor key.
- In the listening clock, angle represents local play time. Color indicates AM or PM, and markers can move inward or outward to reduce overlap. Top songs appear in a scatter plot of album or single release year versus Spotify rank. The plot positions stay fixed when playback order changes.
- Pitch can represent time of day, track duration, primary artist, album release year, artist genre, or rank in a top-songs view.
- Rhythm can preserve compressed gaps between listening events, use equal spacing, or leave more space after longer tracks.
- Timbre can represent playback context, assign wave shapes by artist genre, or make longer tracks sound brighter. You can also choose a single sine or triangle wave.
- Key selects a major or natural minor scale. Tempo changes playback speed.
- Tempo controls note length. Track duration shapes the motif’s second note and can also affect phrase spacing or timbre through the corresponding controls.

The app synthesizes new tones with the Web Audio API. It does not download, replay, or modify Spotify audio.

Album release year describes the listed release, which may be a reissue. The sample snapshot does not include artist genres. Spotify restricts the Audio Features endpoint that provides track BPM and danceability.

## Commands

```bash
npm run typecheck
npm run build
npm run preview
```

## Sources

- [Spotify: Get Recently Played Tracks](https://developer.spotify.com/documentation/web-api/reference/get-recently-played)
- [Spotify: Get User's Top Items](https://developer.spotify.com/documentation/web-api/reference/get-users-top-artists-and-tracks)
- [Spotify: Audio Features access changes](https://developer.spotify.com/blog/2024-11-27-changes-to-the-web-api)
- [Spotify: Authorization Code with PKCE](https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow)
- Matt Russo, [“Sonification 101”](https://medium.com/@astromattrusso/sonification-101-how-to-convert-data-into-music-with-python-71a6dd67751c)
