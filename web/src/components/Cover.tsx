import type { Song } from "@/lib/api";

type Props = { song: Pick<Song, "id" | "cover">; className?: string };

/** The picture in the file, or a quiet page of lyric lines that is always the same for one song. */
export function Cover({ song, className = "" }: Props) {
  const shape = `aspect-square shrink-0 rounded ${className}`;
  if (song.cover) return <img src={`/api/songs/${song.id}/cover`} alt="" loading="lazy" className={`object-cover ${shape}`} />;
  const digit = (i: number) => parseInt(song.id[i] ?? "0", 16) || 0;
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className={`bg-raised ${shape}`}>
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x="24" y={29 + i * 12} width={20 + digit(i) * 2.1} height="4" rx="2" className={i === digit(4) % 4 ? "fill-accent" : "fill-soft/45"} />
      ))}
    </svg>
  );
}
