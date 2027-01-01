# Song Toolbox

**You already have the songs. This is what you can do on top of them.**

Song Toolbox turns a normal song file into something you can sing, re-key, practise, record and mix. It runs on your own computer, with no ads and no account. It is free software under the [AGPL-3.0](LICENSE), and donations pay for it. No feature is locked.

**[Watch the two-minute video, or try it in your browser](https://songtoolbox.vandycklai.com)**

![Singing a song, with the original singer turned down and the words lit up in time](docs/singing.png)

## What it adds to a song

| You have | Song Toolbox gives you |
|---|---|
| A song with a singer on it | Separate volumes for the singer and the music, so you can take over or keep a quiet guide |
| No lyrics | The words written down and lit up in time. Paste the real lyrics to correct them, or fix any word by hand |
| Words in Chinese, Japanese or Korean | The same words in Latin letters under each line: pinyin, jyutping or romaji |
| A song too high or too low | Any key, live, without changing the speed. Sing two notes once and it suggests a key for every song |
| A line you keep getting wrong | That line on repeat, as slowly as you need |
| A YouTube video to practise with | Half speed, one part on repeat, your words beside it, and a recording of your voice alone |
| Your own voice | A recording over the music, with levels and timing you can change afterwards |
| A microphone | The tune drawn as you sing, your own pitch on it, and a score out of 100. Reverb and echo if you want them |
| A song that sounds dry | Reverb and echo on the whole song, while you listen and in the files you save |
| Two or three songs | One mix, matched in key and beat |
| Playlists on Spotify or Apple Music | The same lists here. Songs you have as files are ready to sing. For the rest it shows where to buy the file, or takes a karaoke video |
| A folder of music | Every song in it, and new ones by themselves when you buy one or copy a CD |
| A room full of friends | A singing queue. They scan a code and pick songs on their phones |
| A finished mix or recording | MP3, M4A, FLAC, WAV or OGG, or a karaoke video with the words lighting up |

It is also an ordinary music player, with playlists, favourites, shuffle and an up-next list. The app speaks English, Deutsch, Español, Français, Bahasa Indonesia, Bahasa Melayu, Português, Tiếng Việt, ไทย, 日本語, 한국어, 简体中文 and 繁體中文. It can write down lyrics in 100 languages.

![Your songs, and what you can do with them](docs/songs.png)

## Where songs can come from

| Source | Play in Song Toolbox | Everything in the table above |
|---|---|---|
| Your own files: downloads you bought, your recordings | Yes | Yes |
| Your own videos: MP4, MOV, M4V, WebM, MKV or AVI | Yes, the sound | Yes |
| A link straight to a music or video file, such as a band's download or a Dropbox file | Yes | Yes |
| Your CDs, on a Mac with a disc drive | Yes | Yes |
| Your own music server: Navidrome, Jellyfin and others that work with Subsonic apps | Yes | Yes |
| Free music from small labels, searched inside the app | Yes | Yes |
| YouTube, Vimeo and SoundCloud links | Yes, in the singing queue | No. They play in their own player, unchanged and with their ads. YouTube links also get speed, repeat, words and a voice recording |
| Spotify and Apple Music | Your playlists, as lists of song names | No. The music is locked to their apps |

Any artist works if you have the file. [LEGAL.md](LEGAL.md) explains why the limits are where they are.

## Install on a Mac

Needs Apple Silicon and macOS 14 or newer.

1. [Download the installer](https://github.com/Laikaiyong/song-toolbox/releases/latest), about 504 MB.
2. Open it and drag Song Toolbox to Applications.
3. Open the app. macOS blocks it the first time, because it is not signed with a paid Apple Developer ID. Go to System Settings, Privacy & Security, and choose Open Anyway.

## Install on Windows

Needs 64-bit Windows 10 or 11 on an Intel or AMD processor. This is the first Windows version, tested on GitHub's computers and not yet on a real home PC. Please [report what goes wrong](https://github.com/Laikaiyong/song-toolbox/issues).

1. [Download the installer](https://github.com/Laikaiyong/song-toolbox/releases/latest), the file that ends in `windows-setup.exe`.
2. Open it. Windows warns you, because the app is not signed with a paid certificate. Choose More info, then Run anyway.

Making a karaoke version is slow on Windows, because it uses the processor and not the graphics card. Thirteen seconds of music took about two minutes on a 4-core test machine, so a whole song may take 20 to 30 minutes. Copying from CDs works on a Mac only.

## First use

The first karaoke song also downloads about 2.5 GB of models.

To build the installers yourself, run `./packaging/mac/build.sh` on a Mac or `packaging/windows/build.ps1` on Windows. They write to `build`.

## Run it from source

You need [uv](https://docs.astral.sh/uv/), [pnpm](https://pnpm.io) and [ffmpeg](https://ffmpeg.org).

```bash
(cd web && pnpm install && pnpm build)
cd engine && uv run song-toolbox
```

Your browser opens at http://127.0.0.1:4870. Songs are kept in `~/Song Toolbox`.

To run a lyrics server: `cd lyrics-server && ADMIN_TOKEN=... uv run python server.py`. Read [LEGAL.md](LEGAL.md) before you make one public.

## Support Song Toolbox

Song Toolbox is free, and it stays free. Every feature works without paying, and donors get no extra features.

**[Donate on Ko-fi](https://ko-fi.com/vandycklai)**

These help just as much:

- Star this repository, so others can find it
- [Report a problem](https://github.com/Laikaiyong/song-toolbox/issues), or tell us which song came out badly
- Fix something, or correct a translation. They were made by a computer and no native speaker has read them yet, so please tell us what sounds wrong. The app's words are in `web/src/i18n`, and each English text is the key

## Tested

On an M2 Max Mac, with three CC BY songs by [Josh Woodward](https://www.joshwoodward.com), who also made the songs and the cover in the pictures, one song takes about 95 seconds to prepare. Words in English and Chinese were tried. Linux, NVIDIA cards, and lyrics in other languages have not been tested.

## Next

Chosen from requests in other open-source karaoke projects:

1. An installer for Linux
2. Translated lyrics under the original words
3. Use the graphics card on Windows
