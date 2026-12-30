# Hairbrush

Play, re-key, sing and mix the music you own. No ads, no account, and your music stays on your computer.

It is free software under the [AGPL-3.0](LICENSE), paid for by donations. No feature is locked.

## What it does

- Plays your own files, a whole folder, or free music from small labels on the Internet Archive
- Favourites, playlists, shuffle, repeat and an up-next list
- Separates the singer from the music, with a volume control for each
- Writes down the words and highlights them as they are sung
- Accepts lyrics you paste, times them, and fills in a chorus the sheet left out
- Lets you fix any word or line time
- Changes key and speed live, and suggests a key that fits your voice
- Repeats one line for practice
- Mixes up to three songs, matched in key and beat
- Keeps a queue of singers. Guests scan a code and pick a song on their phone
- Records you over the music, with levels and timing you can change afterwards
- Saves as MP3, M4A, FLAC, WAV or OGG
- Shares lyric timings through an optional server

## Which songs work

Any song by any artist, if you have the file and it is not copy-protected: bought downloads, your own CDs, your own recordings. Songs saved inside Spotify, Apple Music or YouTube Music are locked to those apps and will not open. See [LEGAL.md](LEGAL.md).

## Install on a Mac

Needs Apple Silicon and macOS 14 or newer. Open the DMG and drag Hairbrush to Applications. There is no release to download yet, so build it first:

```bash
./packaging/mac/build.sh       # writes build/mac/Hairbrush-<version>-apple-silicon.dmg
```

Without a paid Apple Developer ID, macOS blocks the app the first time on other Macs. Go to System Settings, Privacy and Security, and choose Open Anyway.

## Run it from source

You need [uv](https://docs.astral.sh/uv/), [pnpm](https://pnpm.io) and [ffmpeg](https://ffmpeg.org).

```bash
(cd web && pnpm install && pnpm build)
cd engine && uv run hairbrush
```

Your browser opens at http://127.0.0.1:4870. The first karaoke song downloads about 2.5 GB of models. Songs are kept in `~/Hairbrush`.

To run a lyrics server: `cd lyrics-server && ADMIN_TOKEN=... uv run python server.py`. Read [LEGAL.md](LEGAL.md) before you make one public.

## Support Hairbrush

Hairbrush is free, and it stays free. Every feature works without paying, and donors get no extra features.

Donations are not open yet. The links will appear here. Until then, these help just as much:

- Star this repository, so others can find it
- [Report a problem](https://github.com/Laikaiyong/hairbrush/issues), or tell us which song came out badly
- Fix something, or translate it

## Tested

On an M2 Max Mac, with three CC BY songs by [Josh Woodward](https://www.joshwoodward.com), one song takes about 95 seconds to prepare. Windows, Linux, NVIDIA cards and languages other than English have not been tested.

## Next

Chosen from requests in other open-source karaoke projects:

1. Installers for Windows and Linux
2. Pitch guide and score
3. Romanised lyrics for Japanese, Chinese and Korean, and translations
4. Navidrome, Jellyfin and Plex libraries
5. Export a karaoke video
