# Spotify Sonification

An interactive sonification of a Spotify listener's recent plays and top songs. Explore a listening clock, hover a track to hear its short synthesized phrase, or play the full sequence. Change the pitch, rhythm, tempo, and key to hear how different choices change what stands out.

## Run locally

```bash
npm install
npm run dev
```

Open the local URL Vite prints, usually `http://localhost:5173/`, to explore all four views using the bundled personal Spotify snapshot. Spotify restricts Personal-tier Web API apps to the owner and five manually added users, so this public version does not offer Spotify sign-in.

In the workspace, select **Recently played** or **Top songs** for roughly four weeks, six months, or one year. Recently played defaults to oldest play first. Top songs defaults to Spotify rank order with equal spacing. Use **Playback order** to change the sequence. The sample uses a static personal Spotify snapshot captured on December 8, 2026. Open **Methods** for the mapping details and **Conclusions** for findings and interpretation limits.

## Sonification mappings

- One play or ranked track = a selectable one- to four-note phrase with a bass note. Notes are added in this order: the selected pitch root, track duration, exact release year relative to the newest release in the view, and primary artist. Every note stays in the selected major or minor key.
- In the listening clock, angle represents local play time. Color indicates AM or PM, and markers can move inward or outward to reduce overlap. Top songs appear in a scatter plot of album or single release year versus Spotify rank. The plot positions stay fixed when playback order changes.
- Pitch can represent time of day, primary artist, album release year, artist genre, or rank in a top-songs view.
- Rhythm can preserve strongly contrasted compressed gaps between listening events, use equal spacing, or leave substantially more space after longer tracks. Each note lengthens to fill its share of the resulting phrase spacing.
- Key selects a major or natural minor scale. Tempo changes playback speed from 56 to 200 BPM.
- Tempo controls playback speed. Track duration shapes the motif’s second note and can also affect phrase spacing through the Rhythm control.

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
