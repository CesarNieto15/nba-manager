"""
Historial real de carrera: estadísticas por temporada (temporada regular) de cada jugador
de la liga actual, desde 2003-04. Usa una página por temporada de Basketball Reference.

Uso: python3 scripts/data/fetch_history.py 2027   (escribe scripts/data/history-<año>.json)
"""
import json
import sys

from fetch_bref import HERE, BREF_TEAMS, fetch, num, table_rows

KEYS = ["games", "games_started", "mp_per_g", "fg_per_g", "fga_per_g", "fg3_per_g", "fg3a_per_g", "ft_per_g", "fta_per_g",
        "orb_per_g", "drb_per_g", "ast_per_g", "stl_per_g", "blk_per_g", "tov_per_g", "pf_per_g", "pts_per_g"]


def main():
    year = int(sys.argv[1]) if len(sys.argv) > 1 else 2027
    current = {p["bref"] for p in json.loads((HERE / f"bref-{year}.json").read_text(encoding="utf-8"))["players"]}
    history: dict[str, dict] = {}
    for season in range(2004, year):
        rows = table_rows(fetch(f"leagues/NBA_{season}_per_game.html"), "per_game_stats")
        seen_total = set()
        teams: dict[str, list[str]] = {}
        for r in rows:
            pid = r["pid"]
            if pid not in current:
                continue
            team = r.get("team_name_abbr") or r.get("team_id") or ""
            if team.endswith("TM"):
                seen_total.add(pid)
                history.setdefault(pid, {})[str(season)] = {"line": {k: num(r.get(k)) for k in KEYS}}
                continue
            teams.setdefault(pid, []).append(BREF_TEAMS.get(team, team))
            if pid not in seen_total and str(season) not in history.get(pid, {}):
                history.setdefault(pid, {})[str(season)] = {"line": {k: num(r.get(k)) for k in KEYS}}
        for pid, ts in teams.items():
            if str(season) in history.get(pid, {}):
                history[pid][str(season)]["teams"] = ts
        print(f"{season}: {len(rows)} filas", flush=True)
    out = HERE / f"history-{year}.json"
    out.write_text(json.dumps(history, ensure_ascii=False), encoding="utf-8")
    print(f"{len(history)} jugadores con historial -> {out}")


if __name__ == "__main__":
    main()
