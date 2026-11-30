"""Refresh data/fpl.json from the public Fantasy Premier League API.

Run by the GitHub Action several times a day, or by hand:  python tools/fetch_fpl.py
Only public endpoints are used; no login or token is needed.

A gameweek is written once the game marks it finished and checked (bonus points and ranks are final). A gameweek
in progress is left out: its points are partial and it has no average yet. The file is rewritten only when a
gameweek row changes, so `updated_utc` is the day the numbers last moved and a run with nothing new commits nothing.
"""
import json, sys, urllib.request, datetime, pathlib

ENTRY = 8737706  # public FPL entry id of the entry the model plans for
UA = {"User-Agent": "Mozilla/5.0 (portfolio tracker; github.com/ADnocap)"}
BASE = "https://fantasy.premierleague.com/api"

def get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)

def main():
    boot = get(f"{BASE}/bootstrap-static/")
    entry = get(f"{BASE}/entry/{ENTRY}/")
    hist = get(f"{BASE}/entry/{ENTRY}/history/")
    events = {e["id"]: e for e in boot["events"]}
    season = None
    # bootstrap-static carries no explicit season string; derive from the first deadline year
    first = boot["events"][0]["deadline_time"][:4]
    season = f"{first}/{str(int(first)+1)[-2:]}"
    final = {e["id"] for e in boot["events"] if e["finished"] and e["data_checked"]}
    gws = []
    for row in hist.get("current", []):
        if row["event"] not in final:
            continue
        ev = events.get(row["event"], {})
        gws.append({
            "gw": row["event"],
            "points": row["points"],
            "total": row["total_points"],
            "rank": row["overall_rank"],
            "gw_rank": row.get("rank"),
            "transfers": row.get("event_transfers", 0),
            "hit": row.get("event_transfers_cost", 0),
            "bench": row.get("points_on_bench", 0),
            "value": row.get("value"),
            "average": ev.get("average_entry_score"),
            "highest": ev.get("highest_score"),
            "chip": None,
        })
    for c in hist.get("chips", []):
        for g in gws:
            if g["gw"] == c["event"]:
                g["chip"] = c["name"]
    last = gws[-1] if gws else {}
    out = {
        "updated_utc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "season": season,
        "entry_id": ENTRY,
        "team_name": entry.get("name"),
        # after the last final gameweek, so the headline agrees with the table while the next one is being played
        "overall_points": last.get("total", entry.get("summary_overall_points")),
        "overall_rank": last.get("rank", entry.get("summary_overall_rank")),
        "total_players": boot.get("total_players"),
        "gameweeks_finished": len(final),
        "gameweeks": gws,
        "source": "fantasy.premierleague.com public API (entry history + bootstrap-static)",
    }
    path = pathlib.Path(__file__).resolve().parents[1] / "data" / "fpl.json"
    if path.exists():
        old = json.loads(path.read_text(encoding="utf-8"))
        if old.get("gameweeks") == gws and old.get("team_name") == out["team_name"]:
            print(f"no change: GW{len(gws)} is still the last final gameweek")
            return 0
    path.write_text(json.dumps(out, indent=1), encoding="utf-8")
    print(f"wrote {path}: GW{len(gws)} total={out['overall_points']} rank={out['overall_rank']}")

if __name__ == "__main__":
    sys.exit(main())
