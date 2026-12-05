# Music Memory - Neon Rhythm Challenge

A Simon-style memory game built with plain HTML, CSS and JavaScript. No build step and no dependencies.

**Play it:** https://sudharsancs17.github.io/Music-Memory-Game/ (needs GitHub Pages turned on in Settings > Pages)

Watch the four glowing pads (Pulse, Beat, Vibe, Wave), listen to the tones, then repeat the sequence. Every round adds one more step.

![Music Memory gameplay](assets/screenshot.png)

## Features
- Four 3D pads with unique Web Audio tones
- Easy, Medium and Hard playback speeds
- Score, personal best per difficulty and statistics, saved in localStorage
- Pause, replay sequence, restart, sound toggle, countdown, level-up animation
- Keyboard (1-4, P, R) and touch support, responsive layout

## How to play
1. Pick a difficulty and press **Start Game**.
2. Watch the pads light up and listen to each tone.
3. When the centre says **Your turn**, repeat the sequence in the same order.
4. Each cleared round adds one more step. A wrong pad ends the game.

## Controls
| Input | Action |
| --- | --- |
| `1` `2` `3` `4` or tap | Press Pulse, Beat, Vibe, Wave |
| `P` | Pause or resume |
| `R` | Replay the sequence |
| `Esc` | Close a popup |

## Difficulty
| Mode | Pad lit for | Gap between pads | Score multiplier |
| --- | --- | --- | --- |
| Easy | 720 ms | 320 ms | x1 |
| Medium | 480 ms | 220 ms | x1.5 |
| Hard | 300 ms | 120 ms | x2 |

Every 3 rounds you level up and playback gets about 8% faster.

## Scoring
Each cleared round scores `(40 + 12 x sequence length) x difficulty multiplier x (1 + 0.15 x (level - 1))`, rounded. Your best score for each difficulty is saved in the browser with `localStorage`.

## Project structure
```
index.html            page markup
css/style.css         all styling and animations
js/script.js          game logic, audio and storage
assets/favicon.svg    tab icon and app icon
assets/screenshot.png gameplay screenshot used in this README
manifest.webmanifest  web app manifest
CHANGELOG.md          release notes
LICENSE               MIT license
```

## Run locally
Open `index.html` in any modern browser.

## Host on GitHub Pages
Settings > Pages > Deploy from a branch > `main` / `(root)`.

## License
MIT. See [LICENSE](LICENSE).
