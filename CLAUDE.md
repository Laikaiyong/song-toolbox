# Song Toolbox

Free, donation-only karaoke and mixing app for music the user owns. Source is public at github.com/Laikaiyong/song-toolbox. Installers are on its Releases page.

- `engine/`: Python, FastAPI. Local app and audio work. Also serves `web/dist`
- `web/`: React, Vite, Tailwind. Live key and speed with Signalsmith Stretch in an AudioWorklet
- `packaging/`: the Mac app in Swift, and the Windows launcher and installer, which GitHub Actions builds
- `site/`: the landing page at https://songtoolbox.vandycklai.com, plain HTML with Vite on Cloudflare. `site/film/` makes its video by driving the real app
- `lyrics-server/`: FastAPI and SQLite. Optional and separate

Read `LEGAL.md` before touching sources, lyrics sharing or models.

## Commands

```bash
cd engine && uv run song-toolbox          # app on :4870. SONG_TOOLBOX_HOME, SONG_TOOLBOX_NO_BROWSER
cd engine && uv run pytest -q
cd lyrics-server && uv run pytest -q
cd web && pnpm dev                    # needs the engine running
cd web && pnpm build
```

Mac app:

```bash
./packaging/mac/build.sh              # app and DMG in build/mac. SIGN_ID="Developer ID Application: ..." for release
./packaging/mac/check.sh <library>    # drives the built app with a pretend microphone. Needs one song ready to sing
```

Windows installer, built and tried on GitHub's Windows machine:

```bash
git push origin main:windows          # runs .github/workflows/windows.yml, about 30 minutes
gh run download <run id> -D build/windows
```

Every text a user reads goes through `t()`. Its English is the key, so a text missing from `web/src/i18n/zh-Hans.json` does not compile. `zh-Hant.json` came from it with OpenCC `s2twp`. The engine writes English only, and `fromEngine` translates it in the page. `packaging/words.py` copies what the phone page, the Mac app and the Windows launcher need, and a test stops if those copies are old. To add a language: a file in `web/src/i18n`, its line in `web/src/lib/i18n.ts` and `CFBundleLocalizations`, then run that script.

The app itself has no deploy. It runs on the user's computer. To release: raise the version in `engine/pyproject.toml`, `engine/song_toolbox/__init__.py` and `web/package.json`, build, run `check.sh`, then `gh release create v<version>` with the DMG. Then change the version and size in `site/index.html`, where the download link names the file, and publish the page.

Landing page and video:

```bash
cd site && pnpm run deploy             # after pnpm exec cf login
cd site/film && uv run --project ../../engine --with playwright --with pillow python film.py <work folder> [scene ...]
```

`site/film/shorts.py` makes the five vertical Shorts the same way. Finished ones and their posting text are in `~/Movies/song-toolbox-shorts`.

After filming, copy `walkthrough.mp4` and `captions.vtt` to `site/public/media` and update the chapter times in `index.html` from `chapters.json`. The page groups the film's 14 scenes under 9 words. Text on a page that the script waits for, such as “Added to the queue”, changes with the app, so a scene that times out is often only that.

The page keeps words to a minimum and looks like a music fantasy: a lake at night where the song is the northern lights and the visitor sings from a boat. It turns to dawn further down. `sky.js` paints the sky, `strings.js` the strings and the notes that rise when the singer is turned down. All of them follow the demo clip's real loudness, kept in `sound.js`, so a new clip needs new letters there. The app itself stays plain.

The page has one AdSense space, between "Bring your music" and the downloads. Keep it away from the Download buttons and the video, or Google may close the account that all of Vandyck's sites share. Auto ads are off for this site in AdSense (Excluded pages) for the same reason. The app has no ads.

## Stack choice

Python because every usable model for voice separation and transcription is in Python. A local web page because it needs no installer to develop. SQLite instead of the MongoDB default, so anyone can host the lyrics server with one file. Runner-up: Tauri with Rust, as Nightingale uses. Tauri can still wrap this app later.

## Look

Minimal and neutral. One accent colour, thin lines, normal type, no decoration. Light or dark follows the system. The singing screen is always dark. Tokens are in `web/src/index.css`. A loud poster style was tried and rejected.

## Learned

- Reverb and echo make a song louder, and peaks then crackle. `effects.level` turns the whole sound down to match, and `effects.ts` has the same sum.
- Pitch is scored with octaves folded, one semitone off allowed, in slots of 0.1 s. The original singer's own voice scored 100, and the same voice 3 semitones off scored 33.
- pykakasi reads 君 as "kun" and 愛してる as "itoshiteru". `latin.py` uses MeCab with IPADIC instead.
- A page in WKWebView only sees the languages listed in `CFBundleLocalizations`.
- Tests must not make a sound on this Mac. `Probe.swift` silences test builds, and Chrome tests need `--mute-audio`.
- On Windows a thread that waits on `stdin` froze the whole engine when PyTorch loaded. There it waits for the launcher process to end instead.
- On Windows the engine gets a hidden console, so FFmpeg does not flash up windows. The launcher gives Edge its own profile, so the process ends when the window closes and the engine can stop.
- Whisper starts a word up to 0.7 s early when silence comes before it. `lyrics.start_with_voice` moves it to where the separated voice begins. The player's clock itself was within 2 ms of the sound in Chrome and WebKit.
- Only one thing plays at a time. `web/src/lib/sound.ts` decides, and Mix and Recordings stay mounted so they play on while the user is on another page.
- Embedded players are driven with `postMessage`, not the services' scripts, because a script in this page could reach the local API. Vimeo takes `ended` as an event name and reports it as `finish`.
- Spotify's data download was read from other projects' parsers, not from a real file. `songlists.py` expects `Playlist1.json` with `items[].track.trackName`, and `YourLibrary.json` with `tracks[].track`.
- `engine/song_toolbox/artists.txt` pairs Chinese singers' names with their English ones, so "Jay Chou" finds 周杰倫. `engine/tools/artist_names.py` makes it from Wikidata.
- YouTube's `oembed` accepts videos that their owner blocks in other players. Only the player knows, and sends `onError` 150 as it loads. `LinkCheck` shows each queued video once to find out.
- Apple's store search only knows a translated name in many countries: 晴天 is "Sunny Day" in Malaysia. `stores.py` then offers it as a guess, and the playlist remembers the shop's name so the bought file still fills the gap. `stores.json` lists the countries where the search returned a price on 2026-12-31.
- `servers.py` was tested against real Navidrome 0.66 and Jellyfin 12.4. Jellyfin ignores an id it cannot read and answers with any song, so the id is compared.
- `weblinks.py` takes one file from a link. Ripping sites hand out links on the services' own sound servers, such as `googlevideo.com`, so those are in its refused list too. Dropbox links were only tested against a pretend server.
- CDs: macOS mounts one as `cddafs` with a sound file for each track and a `.TOC.plist`. No drive was at hand, so this was tested with a copy of that layout only. MusicBrainz often answers 503, hence the retries.
- The engine opens the Mac's folder window with `osascript`, because a web page never learns a folder's path.
- `AppDelegate` decides which files the Mac app can open. A new `<input type="file">` type must be added there too.
- WebKit's audio worklet reports time 0 for its first block if nothing was played before. Chrome does not. Test recording to a video in the packaged app, not only in Chrome.
- WebKit holds microphone requests while the window is covered, so tests must keep it visible.
- `packaging/mac/build.sh` stops if any file contains the builder's home folder name. Python packages compiled on this machine leak it.
- A signed app must not change, so Python bytecode is compiled before signing and the engine runs with `-B`.
- The engine quits when its input closes (`SONG_TOOLBOX_CHILD`), so a crashed window never leaves it running.
- With a VPN on, the default route is not the Wi-Fi address. `party.pick_address` reads the network cards instead.
- `scrollIntoView` and `scrollTo` return promises in new Chrome. An effect must not return them, or React crashes.

- Cloudflare serves static files whole, so Safari and chapter links could not use the video. `site/worker.js` sends parts of it. The live asset store sends no `content-length`, though the local one does, so the build writes the size in. Test partial loading on the live page. For a few minutes after a new video goes up it can answer 500, which then clears by itself.
- The demo music is by Josh Woodward, CC BY 4.0. His credit must stay on the page and in the video. The page says that his vocal stands in for the singer and that the narrator is an AI voice.
- Pasted lyrics often say "Chorus" instead of repeating it. Forced aligners such as Qwen3 assume every sung word is present, so they fail. `lyrics.time_sheet` matches the sheet to the transcript instead.
- Averaged beats gave a tempo up to 3 bpm off. `music.find_pulse` fits one pulse to the whole song. It assumes a steady tempo, so live recordings may drift.
- Key detection got 2 of 3 test songs right. The third was a fifth off.
- Whisper on the Apple GPU took 9 s, against 92 s on the CPU.
- The stretch node must have one input, even if unused, or it dies when paused.
