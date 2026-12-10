# Yalper

Yalper is a reverse-speech party game for one phone passed between players. Yalper is "replay" backwards.

After the Start page the whole game happens on one screen with three steps, all always available:

1. The word: say a word or phrase (up to 10 seconds), then play it as recorded or backwards, as often as you like.
2. The mimic: copy the backwards sound. Play your mimic as recorded or backwards; a good copy played backwards sounds like the original.
3. The next player guesses what was said, then Reveal the word plays the original.

One record button sits under a Word / Mimic switch that says what the next recording is. The switch moves only when you move it, and recording into a slot that already has a clip replaces it once the new one is processed. Nothing plays by itself and no step is locked: a play button is disabled only while its clip does not exist yet, and every control but the record button waits while a recording or its processing is under way. New round clears both clips and sets the switch back to Word.

## Privacy

Recordings stay on the device. There is no server: the app is static files, nothing is uploaded, and no analytics or third-party code is loaded. The Content Security Policy in `app/index.html` enforces this in the browser by allowing connections to the app's own origin only. The microphone is requested on the first Record tap, never on page load.

## Browsers

iOS Safari 14.5 or later and current Android Chrome. The microphone needs a secure page (HTTPS or `localhost`). The iPhone silent switch mutes Web Audio: the app asks Safari 16.4 and later to play through it, and on older iOS you need to turn the switch off or the clips play without sound.

## Run locally

Serve `app/` with any static file server:

```
python3 -m http.server --directory app 8000
```

Open `http://localhost:8000`. On a phone, `localhost` is the phone itself, so to try it there use the deployed HTTPS site.

## Tests

Node 24, no installs:

```
node --test
```

## Deploy

`.github/workflows/deploy.yml` publishes `app/` to GitHub Pages on every push to `main`. One-time setup: in the repository settings, set Pages source to GitHub Actions. Until then the workflow fails on `main`. The site is served at `https://<owner>.github.io/<repository>/`; every URL in the app is relative, so any static host serving the contents of `app/` works, from a domain root or a subpath.

## Install to the home screen

- iOS: open the site in Safari, tap Share, then Add to Home Screen.
- Android: open the site in Chrome, then use the menu's Install app or Add to Home screen.

The service worker caches the app so it opens offline, and fetches the network first so a new deploy shows up on the next open without a version bump.

## Where to build next

- `app/js/audio/index.js` is the audio interface: recording, decoding, trimming, reversing and playback. Screens import only this file.
- `app/js/game/flow.js` is the pure state machine for the game: what the next recording is, which clips exist, what is in progress and the current error. Rounds, scoring and prompts belong here and in new modules beside it.
- `app/js/ui/app.js` renders the flow's state into the Start page and the game screen in `app/index.html`.
