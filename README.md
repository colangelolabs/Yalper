# Yalper

Yalper is a reverse-speech party game for one phone passed between players. Yalper is "replay" backwards.

After the Start page the whole game happens on one screen with two cards, which you swipe between or reach by tapping the dots under them:

1. The word ("Say a word"): say a word or phrase (up to 10 seconds), then play it as recorded or backwards.
2. The mimic ("Mimic it"): copy the backwards sound, then play your mimic backwards; a good copy sounds like the original. A small button on this card plays the word backwards again, so you can practise without swiping back.

Each card has its own record button with a countdown ring, so the card you are on is the clip you record, and two round play buttons: play (right-pointing triangle) and play backwards (left-pointing triangle with a bar). While a clip plays its button shows a stop square. Friends guess from the mimic played backwards; playing the word as recorded is the reveal.

Recording into a card that already has a clip replaces it once the new one is processed. Nothing plays by itself and no step is locked: a play button is disabled only while its clip does not exist yet. While a recording or its processing is under way the cards cannot be swiped and every control but the record button being used waits. The New round button in the top bar clears both clips and any error and returns to the first card; it is faint while there is nothing to clear. Apart from the name, the New round button, the card labels and numerals and the seconds left while recording, the screen has no text; controls are icons with accessible names, and only errors show a sentence, on the card whose recording failed.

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
- `app/js/game/flow.js` is the pure state machine for the game: which clip is being recorded, which clips exist, what is in progress and the current error. Rounds, scoring and prompts belong here and in new modules beside it.
- `app/js/ui/app.js` renders the flow's state into the Start page and the game screen in `app/index.html`.
