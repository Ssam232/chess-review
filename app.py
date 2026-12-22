"""Chess Game Review — Streamlit app.

The board, Stockfish engine, puzzles and openings all run in the browser (see frontend/).
This server adds the part a browser page can't do on its own: fetching your games from chess.com.

Links you can bookmark:
  ?user=Ssam232            show Ssam232's recent chess.com games in "New game"
  ?user=Ssam232&latest=1   open straight into an analysis of Ssam232's newest game
  ?pgn=<url-encoded PGN>   analyze that game right away (handy for an iOS Shortcut)
"""
import datetime as dt
import json
import mimetypes
import os
import pathlib
import time

from concurrent.futures import ThreadPoolExecutor

import requests
import streamlit as st
import streamlit.components.v1 as components

mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("text/javascript", ".js")

st.set_page_config(page_title="Chess Game Review", page_icon="♞", layout="wide", initial_sidebar_state="collapsed")
st.markdown(
    """
    <style>
      #MainMenu, header, footer, [data-testid="stHeader"], [data-testid="stDecoration"], [data-testid="stToolbar"] {display: none !important;}
      .block-container, [data-testid="stMainBlockContainer"] {padding: 0 !important; max-width: 100% !important;}
      [data-testid="stMain"], [data-testid="stAppViewContainer"] > section {padding-top: 0 !important;}
      [data-testid="stVerticalBlock"] {gap: 0 !important;}
      html, body, .stApp, [data-testid="stAppViewContainer"], [data-testid="stMain"] {overflow: hidden !important; overscroll-behavior: none;}
      [data-testid="stAppViewContainer"] {background: #312e2b;}
      iframe {border: 0; display: block;}
    </style>
    """,
    unsafe_allow_html=True,
)

API = "https://api.chess.com/pub/player/{user}/games/archives"
HEADERS = {"User-Agent": "chess-review-streamlit/1.0 (personal game review app)"}
MOCK = os.environ.get("CHESS_REVIEW_MOCK")
DEFAULT_USER = os.environ.get("CHESS_USER", "Ssam232")  # so the first load already has your games
SESSION = requests.Session()
SESSION.headers.update(HEADERS)  # path to a JSON file of chess.com games, for offline testing


def _get_json(url: str) -> dict:
    r = SESSION.get(url, timeout=8)
    if r.status_code == 404:
        raise LookupError("not found")
    r.raise_for_status()
    return r.json()


@st.cache_data(ttl=20, show_spinner=False)
def recent_games(user: str, bust: int = 0, limit: int = 12) -> list[dict]:
    """The user's newest finished standard-chess games, newest first."""
    if MOCK:
        games = json.loads(pathlib.Path(MOCK).read_text())["games"]
    else:
        # this month and last month, fetched side by side (no need to ask for the list of months first)
        today = dt.datetime.now(dt.timezone.utc).replace(day=1)
        months = [today, (today - dt.timedelta(days=1)).replace(day=1)]
        base = f"https://api.chess.com/pub/player/{user.lower()}/games/"

        def month(d):
            try:
                return _get_json(base + d.strftime("%Y/%m")).get("games", [])
            except LookupError:
                return []

        with ThreadPoolExecutor(2) as pool:
            this, last = pool.map(month, months)
        if not this and not last:
            _get_json(API.format(user=user.lower()))  # raises LookupError for a username chess.com doesn't know
        games = this + last
    out = []
    for g in sorted(games, key=lambda g: g.get("end_time", 0), reverse=True):
        if g.get("rules", "chess") != "chess" or not g.get("pgn"):
            continue
        w, b = g.get("white", {}), g.get("black", {})
        hero = "w" if w.get("username", "").lower() == user.lower() else "b"
        me = w if hero == "w" else b
        res = me.get("result", "")
        result = "win" if res == "win" else "draw" if res in {"agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"} else "loss"
        out.append({
            "id": g.get("uuid") or g.get("url"),
            "url": g.get("url", ""),
            "pgn": g["pgn"],
            "white": w.get("username", "?"), "black": b.get("username", "?"),
            "whiteElo": w.get("rating", ""), "blackElo": b.get("rating", ""),
            "heroColor": hero, "result": result,
            "timeClass": g.get("time_class", ""), "end": g.get("end_time", 0),
        })
        if len(out) >= limit:
            break
    return out


# ---------- who are we fetching for ----------
qp = st.query_params
if "user" not in st.session_state:
    st.session_state.user = qp.get("user", "") or DEFAULT_USER
if "bust" not in st.session_state:
    st.session_state.bust = 0

# the page tells us its username (and asks for refreshes) through the component's value
incoming = st.session_state.get("chess_review")
if isinstance(incoming, dict):
    if incoming.get("user") and not qp.get("user"):
        st.session_state.user = incoming["user"]
    if incoming.get("refresh") and incoming["refresh"] != st.session_state.get("last_refresh"):
        st.session_state.last_refresh = incoming["refresh"]
        st.session_state.bust = int(time.time())

args: dict = {"user": st.session_state.user or None}
user = st.session_state.user
if user:
    try:
        args["recent"] = recent_games(user, st.session_state.bust)
    except LookupError:
        args["error"] = f'chess.com has no player called "{user}". Check the username in New game.'
    except Exception:
        args["error"] = "Couldn't reach chess.com just now. Try Refresh in a minute, or paste the game instead."

# ---------- open straight into an analysis ----------
if qp.get("pgn"):
    args["autoload"] = {"id": "pgn:" + str(hash(qp.get("pgn"))), "pgn": qp.get("pgn")}
elif qp.get("latest") in {"1", "true", "yes"} and args.get("recent"):
    newest = args["recent"][0]
    args["autoload"] = {"id": newest["id"], "pgn": newest["pgn"], "url": newest.get("url", "")}

FRONTEND = pathlib.Path(__file__).parent / "frontend"
chess_review = components.declare_component("chess_review", path=str(FRONTEND))
chess_review(key="chess_review", default=None, **args)
