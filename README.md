# Listening, Rendered

An interactive sonification of a Spotify listener's 50 most recently played tracks. Each play becomes one synthesized note; users can change which data dimensions control pitch, rhythm, and timbre to hear how representational choices change the story.

## Run locally

```bash
npm install
npm run dev
```

The app works immediately with a fictional demo dataset. To use live listening history:

1. Create an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Add the redirect URI shown in the app's **Spotify setup** dialog. For Vite's default local server this is normally `http://localhost:5173/`.
3. Paste the app's Client ID into the dialog and connect.

Spotify requires the `user-read-recently-played` scope. The PKCE authorization flow stores the token only in the current browser; no client secret or application server is used. Development Mode eligibility and user limits are controlled by Spotify.

## Sonification mappings

- One recently played track = one synthesized note.
- Pitch can represent time of day, track duration, or primary artist.
- Rhythm can preserve compressed gaps between listening events or use equal spacing.
- Timbre can distinguish playback context (playlist, album, artist, collection) or use a neutral sine wave.
- Track duration controls note length.

The app synthesizes new tones with the Web Audio API. It does not download, replay, or modify Spotify audio.

## Commands

```bash
npm run typecheck
npm run build
npm run preview
```

## Sources

- [Spotify: Get Recently Played Tracks](https://developer.spotify.com/documentation/web-api/reference/get-recently-played)
- [Spotify: Authorization Code with PKCE](https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow)
- Matt Russo, [“Sonification 101”](https://medium.com/@astromattrusso/sonification-101-how-to-convert-data-into-music-with-python-71a6dd67751c)
