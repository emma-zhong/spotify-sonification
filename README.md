# Listening, Rendered

An interactive sonification of a Spotify listener's recent plays and top songs. Each entry becomes a synthesized note. Change the pitch, rhythm, and timbre mappings to hear how different choices change what stands out.

## Run locally

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173/` to try the demo. To enable Spotify sign-in, configure one Spotify developer app for the deployment:

1. Create an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Register `http://127.0.0.1:5173/` for local testing and your exact deployed HTTPS URL with a trailing slash (for example, `https://your-project.vercel.app/`) as redirect URIs. Register each preview domain separately if you want Spotify sign-in there. [Spotify redirect URI rules](https://developer.spotify.com/documentation/web-api/concepts/redirect_uri)
3. For local development, copy `.env.example` to `.env.local`, set `VITE_SPOTIFY_CLIENT_ID` to the app's public Client ID, and restart Vite. In Vercel, set the same variable under **Settings → Environment Variables** and redeploy so Vite includes it in the build. Keep your Spotify Client Secret out of client-side configuration.
4. If your Spotify app uses Development Mode, add your testers to its user allowlist. [Spotify quota modes](https://developer.spotify.com/documentation/web-api/concepts/quota-modes)

Visitors click **Connect Spotify** and approve the `user-read-recently-played` and `user-top-read` permissions in a Spotify popup. They can also choose **Use sample data** to try all four views without signing in.

In the workspace, select **Recently played** or **Top songs** for roughly four weeks, six months, or one year. Recently played uses individual play events. Top songs uses Spotify's affinity ranking and plays in rank order, with equal spacing by default. The samples use fictional rankings and metadata. Open **Methods & Conclusions** from the workspace to read how the app maps the data to sound.

## Sonification mappings

- One recently played track = one synthesized note.
- Pitch can represent time of day, track duration, primary artist, album release year, artist genre, or rank in a top-songs view.
- Rhythm can preserve compressed gaps between listening events, use equal spacing, or leave more space after longer tracks.
- Timbre can represent playback context, assign wave shapes by artist genre, or make longer tracks sound brighter. You can also choose a single sine or triangle wave.
- Key selects a major or natural minor scale. Tempo changes playback speed.
- Track duration controls note length.

The app synthesizes new tones with the Web Audio API. It does not download, replay, or modify Spotify audio.

In a live Spotify view, select **Load artist genres** to fetch tags for the primary artists. The app uses the first available tag for each artist, which may differ from a song's genre. The field is deprecated and availability varies. Album release year describes the listed release, which may be a reissue. Spotify restricts the Audio Features endpoint that provides track BPM and danceability.

## Commands

```bash
npm run typecheck
npm run build
npm run preview
```

## Sources

- [Spotify: Get Recently Played Tracks](https://developer.spotify.com/documentation/web-api/reference/get-recently-played)
- [Spotify: Get User's Top Items](https://developer.spotify.com/documentation/web-api/reference/get-users-top-artists-and-tracks)
- [Spotify: Get Artist](https://developer.spotify.com/documentation/web-api/reference/get-an-artist)
- [Spotify: Audio Features access changes](https://developer.spotify.com/blog/2024-11-27-changes-to-the-web-api)
- [Spotify: Authorization Code with PKCE](https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow)
- Matt Russo, [“Sonification 101”](https://medium.com/@astromattrusso/sonification-101-how-to-convert-data-into-music-with-python-71a6dd67751c)
