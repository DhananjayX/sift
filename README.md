# Sift

A calm, super-simple, offline-first task manager built as a single-page Progressive Web App (PWA) with zero external dependencies.

## Features
- **Live natural-language capture** — type `Call Sam tmr 3pm !high #work 15m`, `daily`, `weekdays`, `in 3 days`, or paste multiple lines at once.
- **Smart "Up next" pick** — ranks tasks automatically by overdue status, due time, priority, and partially completed steps, with **Any / 15m / 30m / 1h** time-window matching.
- **One-tap breakdown** — tap any task and hit **Break it down** to generate bite-sized steps.
- **Focus mode** — one task, one countdown and its steps. Starts right away (`Space` pauses/resumes).
- **Swipe** — swipe a task right to complete it; in **Done**, swipe left to make it active again.
- **Installable & offline-ready** — works without internet after first load and saves everything locally in your browser (`localStorage`).
- **Light / Dark / Auto theme** — respects system preferences with a manual toggle in the `⋯` menu.
- **Backups & Undo** — JSON export/import, Markdown copy, and full Undo (`⌘/Ctrl + Z`).

## Install on Mobile
Open the GitHub Pages URL on your phone:
- **iPhone (Safari):** Share → **Add to Home Screen**
- **Android (Chrome):** Menu (`⋮`) → **Install app** / **Add to Home screen**

## Tests
`./tests/run.sh` runs the browser tests in headless Chrome (needs `python3` and Chrome or Chromium, no packages to install).
