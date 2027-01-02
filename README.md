# Sift

A calm, super-simple, offline-first task manager built as a single-page Progressive Web App (PWA) with zero external dependencies.

## Features
- **Live natural-language capture** — type `Call Sam tmr 3pm !urgent #work 15m`, `daily`, `weekdays`, `in 3 days`, or paste multiple lines at once.
- **Smart "Up next" pick** — ranks tasks automatically by overdue status, due time, priority, and partially completed steps.
- **Break it down** — type or paste `milk, eggs, bread` and each item becomes a step to tick off.
- **Profiles** — start as **Me**, try things out in **Dummy** with sample data, or add your own such as Work. Each has its own tasks, goals and history.
- **Three taps** — tap the circle to finish a task (the row waits 5 seconds with Undo), the title for its details, or the rest of the row for its steps.
- **Anniversaries** — yearly dates such as birthdays, with a reminder when you open Sift a few days before.
- **Done or not done** — swipe a task right when it is done, left when it is not. Both move it to **History**, where a right swipe deletes it and a left swipe makes it active again.
- **Goals** — long-term aims with a target date and a reason. Type anywhere and tap **Is goal?** to add one. Link tasks to a goal to see its next step and what you did this week.
- **Reports for repeating tasks** — streak, best streak and a calendar in the task's details. Tap a day to correct it.
- **Installable & offline-ready** — works without internet after first load and saves everything locally in your browser (`localStorage`).
- **Light / Dark / Auto theme** — respects system preferences with a manual toggle in the `⋯` menu.
- **Backups & Undo** — JSON export/import, Markdown copy, and full Undo (`⌘/Ctrl + Z`).

## Install on Mobile
Open the GitHub Pages URL on your phone:
- **iPhone (Safari):** Share → **Add to Home Screen**
- **Android (Chrome):** Menu (`⋮`) → **Install app** / **Add to Home screen**

## Tests
`./tests/run.sh` runs the browser tests in headless Chrome (needs `python3` and Chrome or Chromium, no packages to install).

## Versions
Release dates, changes and contributors are in [`versions.json`](versions.json). The app shows the same list when you tap the version number in the footer.
