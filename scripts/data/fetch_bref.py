"""
Descarga de Basketball Reference las páginas necesarias para armar la liga real
y las resume en scripts/data/bref-<año>.json.

Uso: python3 scripts/data/fetch_bref.py 2027
Las páginas quedan en caché en scripts/data/raw/ (no se suben a git).
Basketball Reference pide no más de 20 solicitudes por minuto: el script espera 3.5 s entre cada una.
"""
import json
import sys
import time
import urllib.request
from pathlib import Path

from lxml import html

BASE = "https://www.basketball-reference.com"
HERE = Path(__file__).resolve().parent
RAW = HERE / "raw"

# Abreviaturas de Basketball Reference -> las del juego.
BREF_TEAMS = {
    "ATL": "ATL", "BOS": "BOS", "BRK": "BKN", "CHO": "CHA", "CHI": "CHI", "CLE": "CLE", "DAL": "DAL",
    "DEN": "DEN", "DET": "DET", "GSW": "GSW", "HOU": "HOU", "IND": "IND", "LAC": "LAC", "LAL": "LAL",
    "MEM": "MEM", "MIA": "MIA", "MIL": "MIL", "MIN": "MIN", "NOP": "NOP", "NYK": "NYK", "OKC": "OKC",
    "ORL": "ORL", "PHI": "PHI", "PHO": "PHX", "POR": "POR", "SAC": "SAC", "SAS": "SAS", "TOR": "TOR",
    "UTA": "UTA", "WAS": "WAS",
}


def fetch(path: str) -> str:
    target = RAW / path.replace("/", "_")
    if target.exists():
        return target.read_text(encoding="utf-8")
    req = urllib.request.Request(BASE + "/" + path, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        text = resp.read().decode("utf-8")
    RAW.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding="utf-8")
    time.sleep(3.5)
    return text


def table_rows(page: str, table_id: str) -> list[dict]:
    """Filas de una tabla (también las que vienen dentro de comentarios HTML)."""
    doc = html.fromstring(page.replace("<!--", "").replace("-->", ""))
    tables = doc.xpath(f'//table[@id="{table_id}"]')
    if not tables:
        return []
    rows = []
    for tr in tables[0].xpath("./tbody/tr"):
        if "thead" in (tr.get("class") or ""):
            continue
        row = {}
        for cell in tr.xpath("./th|./td"):
            stat = cell.get("data-stat")
            if not stat:
                continue
            row[stat] = cell.text_content().strip()
            if cell.get("class"):
                row[stat + "_class"] = cell.get("class")
            if stat in ("player", "name_display"):
                pid = cell.get("data-append-csv")
                if not pid:
                    links = cell.xpath(".//a/@href")
                    if links and "/players/" in links[0]:
                        pid = links[0].rsplit("/", 1)[-1].replace(".html", "")
                row["pid"] = pid
                row["player"] = row[stat]
        if row.get("pid"):
            rows.append(row)
    return rows


def num(value):
    if value is None:
        return None
    v = str(value).replace("$", "").replace(",", "").replace("%", "").strip()
    if v == "":
        return None
    try:
        return float(v)
    except ValueError:
        return None


def height_cm(ht: str):
    try:
        feet, inches = ht.split("-")
        return round((int(feet) * 12 + int(inches)) * 2.54)
    except ValueError:
        return None


STAT_KEYS = ["games", "games_started", "mp_per_g", "fg_per_g", "fga_per_g", "fg3_per_g", "fg3a_per_g", "ft_per_g", "fta_per_g",
             "orb_per_g", "drb_per_g", "ast_per_g", "stl_per_g", "blk_per_g", "tov_per_g", "pf_per_g", "pts_per_g"]
SHOOT_KEYS = ["pct_fga_00_03", "pct_fga_03_10", "pct_fga_10_16", "pct_fga_16_xx", "pct_fga_fg3a",
              "fg_pct_00_03", "fg_pct_03_10", "fg_pct_10_16", "fg_pct_16_xx"]


ADV_KEYS = ["obpm", "dbpm", "bpm", "dws", "ws_per_48", "usg_pct", "drb_pct", "stl_pct", "blk_pct"]


def season_stats(year: int) -> dict:
    """Estadísticas por jugador de una temporada (fila total si jugó en varios equipos)."""
    out: dict[str, dict] = {}
    per_game = table_rows(fetch(f"leagues/NBA_{year}_per_game.html"), "per_game_stats")
    for r in per_game:
        pid = r["pid"]
        team = r.get("team_name_abbr") or r.get("team_id") or ""
        if pid in out and not team.endswith("TM"):
            continue  # ya tenemos la fila total (2TM, 3TM)
        out[pid] = {k: num(r.get(k)) for k in STAT_KEYS}
    shooting = table_rows(fetch(f"leagues/NBA_{year}_shooting.html"), "shooting")
    seen = set()
    for r in shooting:
        pid = r["pid"]
        team = r.get("team_name_abbr") or r.get("team_id") or ""
        if pid in seen and not team.endswith("TM"):
            continue
        seen.add(pid)
        if pid in out:
            out[pid]["shooting"] = {k: num(r.get(k)) for k in SHOOT_KEYS}
    advanced = table_rows(fetch(f"leagues/NBA_{year}_advanced.html"), "advanced")
    seen = set()
    for r in advanced:
        pid = r["pid"]
        team = r.get("team_name_abbr") or r.get("team_id") or ""
        if pid in seen and not team.endswith("TM"):
            continue
        seen.add(pid)
        if pid in out:
            out[pid]["advanced"] = {k: num(r.get(k)) for k in ADV_KEYS}
    return out


def main():
    year = int(sys.argv[1]) if len(sys.argv) > 1 else 2027
    players: dict[str, dict] = {}
    for bref, abbrev in BREF_TEAMS.items():
        for r in table_rows(fetch(f"teams/{bref}/{year}.html"), "roster"):
            name = r["player"].replace("\xa0", " ")
            two_way = "(TW)" in name
            p = {
                "bref": r["pid"],
                "name": name.replace("(TW)", "").strip(),
                "twoWay": two_way,
                "team": abbrev,
                "pos": r.get("pos"),
                "heightCm": height_cm(r.get("height", "")),
                "weightLb": num(r.get("weight")),
                "birthDate": r.get("birth_date"),
                "exp": r.get("years_experience"),
            }
            players[r["pid"]] = p
        print(f"plantilla {abbrev}: ok", flush=True)

    contracts = table_rows(fetch("contracts/players.html"), "player-contracts")
    seasons = [f"y{i}" for i in range(1, 7)]
    for r in contracts:
        p = players.get(r["pid"])
        if not p:
            continue
        salaries = [num(r.get(k)) for k in seasons]
        # Corta en el primer año vacío.
        clean = []
        for s in salaries:
            if s is None:
                break
            clean.append(int(s))
        p["salaries"] = clean
        if clean:
            last_class = r.get(f"y{len(clean)}_class", "")
            if "salary-pl" in last_class:
                p["option"] = "player"
            elif "salary-tm" in last_class:
                p["option"] = "team"
        p["guaranteed"] = num(r.get("remain_gtd"))

    stats_now = season_stats(year)
    stats_prev = season_stats(year - 1)
    for pid, p in players.items():
        p["stats"] = {str(year): stats_now.get(pid), str(year - 1): stats_prev.get(pid)}

    out = HERE / f"bref-{year}.json"
    out.write_text(json.dumps({"season": year, "players": list(players.values())}, ensure_ascii=False, indent=1), encoding="utf-8")
    with_contract = sum(1 for p in players.values() if p.get("salaries"))
    print(f"{len(players)} jugadores, {with_contract} con contrato -> {out}")


if __name__ == "__main__":
    main()
