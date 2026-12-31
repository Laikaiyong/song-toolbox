# Legal notes

Checked 2026-12-30. These are design rules, not legal advice.

## Rules for the code

1. **No downloading from Spotify, YouTube, Apple Music or similar.** Their terms forbid it, and projects that did it have been taken down. Being free and open source changes nothing.
2. **Links play in the service's own player.** `links.py` only reads a title. The player is never covered, changed, hidden or recorded. Speed and repeat use YouTube's own player commands. Words the user pasted sit beside it, and a recording holds the microphone only. The player stays at least 200 by 200 pixels, because [YouTube's rules](https://developers.google.com/youtube/terms/required-minimum-functionality) ask for that. Spotify is left out: its rules forbid pairing its music with lyrics or games.
   This is also true for Vimeo and Dailymotion. A download option for any of these sites is not accepted, with or without a warning.
   Playlists may come from Spotify and Apple Music, as names only. The user brings a file they got from that service, so the app has no Spotify login, uses none of its programming tools and reads no audio.
3. **Never advertise or suggest illegal use.** In the US, *Cox v. Sony* (2026) limits liability for others' infringement to makers who induce it or who build a service tailored to it. Other countries have their own rules.
4. **A warning does not move the blame.** It shows good intent. It does not bind a rights owner, and it does not protect something we do ourselves, such as hosting lyrics.
5. **Shop links are plain links.** `stores.py` asks Apple's public search for one song, only when the user presses Buy, and sends the song's name and country. There is no affiliate code, so nothing is earned. Never bring back an answer as a file.
6. **The music folder is only read.** `folder.py` copies files into the library and leaves locked ones out. It must never try to open a locked file.
7. **Only offer music with a licence that allows changes.** `sources.py` accepts CC BY, CC BY-SA and public domain. It reads the licence from the archive, never from the browser. It only accepts the `netlabels` collection, because uploaders elsewhere mark famous commercial songs as open.
8. **Model weights need their own licence check.** Demucs code is MIT, but its author says the weights are for scientific use only. We use Mel-Band RoFormer by Kimberley Jensen and Whisper, both published as MIT.
9. **Check library licences too.** `diffq` is non-commercial only. `pyproject.toml` keeps it out. Do not let it back in.

## Famous songs

| What a user does | Where that stands |
|---|---|
| Plays, re-keys or sings a song they bought, at home | The normal use. Rules on private copies differ by country, and some do not allow copying your own CD |
| Adds a song saved inside a streaming app | Blocked. The files are locked, and removing the lock is illegal in many countries |
| Posts a recording, mix or video | Needs permission. Platforms may mute it, take it down or pay the owner instead |
| Sings in a bar, shop or event | The venue needs a public performance licence, and often a separate karaoke licence |

## Lyrics

Lyrics are owned by songwriters and publishers, including words a user typed from memory or a computer transcribed. Publishers have sued lyrics sites and won.

| The sender says | What the server stores |
|---|---|
| I wrote them, or I have permission | Words and timings |
| Public domain or openly licensed, with a link | Words and timings |
| Someone else's, or not sure | Timings only |

Sharing full words of commercial songs needs a licence, for example from LyricFind or Musixmatch, or from the publishers.

## Before running a public lyrics server

- Register a DMCA agent with the US Copyright Office and publish the contact details
- Publish terms, a privacy notice and a policy for repeat offenders
- Read `/admin/reports` often. A copyright report hides the entry at once
- Ask a lawyer about the country you operate from
