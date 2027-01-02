# Sift: development rules

Sift is a small offline-first to-do PWA. Nearly the whole app is in `index.html`
(plain HTML, CSS and JS). User data lives only in the browser's localStorage.

## Backward compatibility

The app version is the one shown in the footer of `index.html`.

- **Version 1.x:** not required. Nobody else uses the app yet, so the data model
  and behaviour may change freely between iterations.
- **Version 2.0 and later:** required for every change.
  - Tasks and preferences saved by any version from 2.0 on must still load, with
    nothing lost. The same goes for exported backup files.
  - Do not rename, remove or change the meaning of a saved field or storage key
    (`sift_tasks_v1`, `sift_goals_v1`, `sift_prefs_v1`, `sift_profiles_v1`) without code that converts the old data.
  - New fields must be optional: the app must work when they are missing.
  - Add a test that loads data in the older format whenever the saved format changes.

Only the project owner decides when the app becomes 2.0. Do not bump it on your own.

## Profiles

Every task and goal belongs to one profile. The "me" profile uses the plain storage keys; others
add their id (`sift_tasks_v1:<id>`). Always go through `keyFor()`, and never let one profile's
data, Undo or timers reach another. Theme and last tab are shared.

## Working on the app

- Keep it free of dependencies and build steps.
- Run `./tests/run.sh` after every change, and add tests for new behaviour.
- When a cached file changes, bump the cache version in `sw.js`, or installed
  copies may keep showing the old one.

## Releasing a version

`versions.json` lists every version, newest first, and the app shows it when the footer
version is tapped. For each release add an entry with the version, the release date and time
(ISO format with time zone), the changes in plain words for users, and the main contributors.
Set the time when it is pushed. Keep the footer version in `index.html` the same as the newest entry.
