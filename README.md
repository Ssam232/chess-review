# Chess Game Review

A chess.com-style game review that runs entirely in your browser:

- **Review**: paste a PGN and Stockfish 19 analyzes it on your device. You get a debrief of the game, a verdict and plain-language reason for every move, accuracy, game phases, opening names, and clock times.
- **Puzzles**: made from your own mistakes, plus missed chances to punish your opponent, plus theme drills (pawn races, mating with a queen or rook, early queen attacks). Uses spaced repetition, so puzzles you miss come back.
- **Openings**: short, high-yield lessons (London, Italian, Caro-Kann, Slav, beating early queen attacks). Watch each line with a reason for every move, then practice it on the board.
- **Progress & Library**: your reviews, trends and puzzle stats, saved in your browser.
- **Straight from chess.com**: the online version lists your recent chess.com games in **New game**. One tap analyzes one.

## Reviews that are ready before you open the app

A GitHub job in this repo (`.github/workflows/analyze.yml`) keeps a watcher running that checks chess.com every 15 seconds. When you've finished a game, it runs full Stockfish on it and saves the review in `frontend/reviews` straight away. Each watcher runs for about 5h40m and starts the next one itself; a 30-minute safety net restarts it if it ever stops. By the time you open the app the game shows **Ready**, opens instantly, and is already counted in Progress and Puzzles.

- The first run imports your last 30 days of games. After that it only analyzes new ones.
- If a game isn't ready yet, tapping it analyzes it on your device as before.
- The same watcher keeps the app awake: Streamlit sleeps free apps after 12 hours without a visitor, so it opens the app in a headless browser every hour (and clicks the wake-up button if it ever does fall asleep).
- To re-run it by hand or import further back: open the repo's **Actions** tab, pick **Analyze new games**, click **Run workflow**, and set the number of days.
- It's free for public repos. GitHub pauses scheduled jobs in repos with no activity for 60 days; the job's own commits count as activity while you keep playing.

## Fast path from "game over" to review

- The first look at a game is ready in a few seconds (a quick pass at depth 10). A deeper pass then runs in the background and updates the review in place. A small "Refining analysis" badge shows how far along it is.
- Pasting a game starts the analysis right away. You can turn this off in **New game**.
- Bookmark or add to your phone's home screen: `https://<your-app>.streamlit.app/?user=Ssam232&latest=1`. Opening it analyzes your newest chess.com game with no taps.
- Other links: `?user=Ssam232` lists your recent games without starting one. `?pgn=<url-encoded PGN>` analyzes that game.

## Run it on your computer

```bash
pip install -r requirements.txt
streamlit run app.py
```

Then open http://localhost:8501.

## Put it online (free, Streamlit Community Cloud)

1. Put everything in this folder on GitHub, including the hidden `.streamlit` folder. This repo already has it.
2. Go to https://share.streamlit.io and sign in with GitHub.
3. Click **Create app**, then **Deploy a public app from GitHub**. Pick your repository, branch `main`, and main file `app.py`.
4. Click **Deploy**. After a minute you get a link like `https://<name>.streamlit.app` that works on any device.

## Good to know

- Free Streamlit apps go to sleep after a few days without visits. The first visit after that shows a "wake up" button and takes about 30 seconds.
- Once anyone asks chess.com for a list of games, it hands out that same copy for 30 minutes (measured Jan 1 2027), so the background watcher can be up to about 30 minutes behind. To get round that, the app keeps one list untouched and asks for it only when you open the app or tap **Refresh**, which normally brings in the game you just finished. It can do that about once every 30 minutes (a second list gives it another try, but that one is sometimes old).
- Never any wait: copy the game's PGN in chess.com and tap **Paste game** on the home screen.
- The chess engine runs in the visitor's browser, so the server does almost nothing and the free tier is plenty.
- Reviews, puzzle progress and lessons are saved in **that browser**. To keep the same history on another device, use the version inside Claude, which saves to your game log.
- The AI-written debriefs ("Get the coach's take", "Write a full coaching report") only appear when the app runs inside Claude.

## Credits

Stockfish (GPLv3) via stockfish.js by Nathan Rugg · chess.js (BSD-2) · Opening names from lichess chess-openings (CC0) · Piece sets from lichess (Staunty, Tatiana, Gioco, Maestro, Fresca by sadsnake1, California by Jerry S.: CC BY-NC-SA 4.0; Cburnett: GPLv2+).
