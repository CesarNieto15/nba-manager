"""
Dueños reales de las selecciones del próximo draft (Tankathon, orden completo).
Tankathon solo publica el draft en curso, así que los años siguientes parten
con cada equipo dueño de sus propias selecciones. Las protecciones no se modelan:
cada selección queda con el dueño que Tankathon proyecta hoy.

Uso: python3 scripts/data/fetch_picks.py 2027   (escribe scripts/data/picks-<año>.json)
"""
import json
import re
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
LOGO = re.compile(r"/nba/([a-z]+)\.svg")
CODES = {"atl": "ATL", "bos": "BOS", "bkn": "BKN", "cha": "CHA", "chi": "CHI", "cle": "CLE", "dal": "DAL", "den": "DEN",
         "det": "DET", "gs": "GSW", "hou": "HOU", "ind": "IND", "lac": "LAC", "lal": "LAL", "mem": "MEM", "mia": "MIA",
         "mil": "MIL", "min": "MIN", "no": "NOP", "ny": "NYK", "okc": "OKC", "orl": "ORL", "phi": "PHI", "phx": "PHX",
         "por": "POR", "sac": "SAC", "sa": "SAS", "tor": "TOR", "utah": "UTA", "uta": "UTA", "wsh": "WAS", "was": "WAS"}


def main():
    year = int(sys.argv[1]) if len(sys.argv) > 1 else 2027
    req = urllib.request.Request("https://www.tankathon.com/full-draft", headers={"User-Agent": "Mozilla/5.0"})
    page = urllib.request.urlopen(req, timeout=60).read().decode("utf-8")
    if f"Full {year} NBA Draft Order" not in page:
        sys.exit(f"Tankathon no muestra el draft {year}")
    rounds = page.split('class="round-title"')[1:3]
    picks = []
    for rnd, chunk in enumerate(rounds, start=1):
        for row in chunk.split('class="pick-number"')[1:]:
            logos = [CODES[c] for c in LOGO.findall(row)]
            if not logos:
                continue
            owner = logos[0]
            original = logos[1] if len(logos) > 1 and 'class="trade"' in row else owner
            picks.append({"season": year, "round": rnd, "original": original, "owner": owner})
    traded = [p for p in picks if p["owner"] != p["original"]]
    (HERE / f"picks-{year}.json").write_text(json.dumps(picks, indent=1), encoding="utf-8")
    print(f"{len(picks)} selecciones, {len(traded)} cambiadas de dueño")


if __name__ == "__main__":
    main()
