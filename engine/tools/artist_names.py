"""Makes song_toolbox/artists.txt: singers with a Chinese name, one a line, with all their names.

Names come from Wikidata, which is in the public domain (CC0).
Run it from engine/: uv run python tools/artist_names.py
"""

import sys
import time
from collections import defaultdict
from pathlib import Path

import httpx

SINGERS = ["Q177220", "Q488205", "Q2252262", "Q753110", "Q639669", "Q36834"]
BANDS = ["Q215380", "Q2088357", "Q216337", "Q641066", "Q9212979", "Q5741069", "Q109940"]
PLACES = ["Q148", "Q865", "Q8646", "Q14773", "Q833", "Q334"]
LANGUAGES = ["en", "mul", "zh", "zh-hans", "zh-hant", "zh-cn", "zh-tw", "zh-hk", "zh-my", "zh-sg"]
BATCH = 250


def ask(client: httpx.Client, query: str) -> list[dict]:
    for wait in (5, 20, 60, 0):
        response = client.post("https://query.wikidata.org/sparql", data={"query": query})
        if response.is_success:
            time.sleep(1)
            return response.json()["results"]["bindings"]
        print("retrying after", response.status_code, file=sys.stderr)
        time.sleep(wait)
    raise SystemExit("Wikidata did not answer.")


def han(text: str) -> bool:
    return any("\u4e00" <= c <= "\u9fff" for c in text)


def main() -> None:
    headers = {"Accept": "application/sparql-results+json", "User-Agent": "artist-names/1.0"}
    with httpx.Client(headers=headers, timeout=90) as client:
        found = set()
        for kinds, is_a, is_from in ((SINGERS, "P106", "P27"), (BANDS, "P31", "P495")):
            for kind in kinds:
                for place in PLACES:
                    # Two or more encyclopedia pages, or the list fills up with people nobody has in a playlist.
                    rows = ask(client, f"SELECT ?a {{ ?a wdt:{is_a} wd:{kind}; wdt:{is_from} wd:{place}; wikibase:sitelinks ?n. FILTER(?n >= 2) }}")
                    found |= {row["a"]["value"].rsplit("/", 1)[1] for row in rows}
            print(len(found), "artists", file=sys.stderr)
        names = defaultdict(set)
        ids = sorted(found)
        for start in range(0, len(ids), BATCH):
            some = " ".join(f"wd:{i}" for i in ids[start:start + BATCH])
            languages = ", ".join(f'"{code}"' for code in LANGUAGES)
            for row in ask(client, f"SELECT ?a ?n {{ VALUES ?a {{ {some} }} ?a rdfs:label|skos:altLabel ?n. FILTER(lang(?n) IN ({languages})) }}"):
                names[row["a"]["value"]].add(" ".join(row["n"]["value"].split()))
    lines = {"\t".join(sorted(n)) for n in names.values() if any(map(han, n)) and not all(map(han, n))}
    target = Path(__file__).parent.parent / "song_toolbox" / "artists.txt"
    target.write_text("\n".join(sorted(lines)) + "\n", encoding="utf-8")
    print(len(lines), "written", file=sys.stderr)


if __name__ == "__main__":
    main()
