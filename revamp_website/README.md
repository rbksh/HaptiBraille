# HaptiBraille website (revamp)

The public website for HaptiBraille, redesigned around the material Braille lives on: embossed paper.
It has the same eight chapters as `web-intro-v3`, with a new home page built around the app itself.

## The idea

- **Paper, not a screen.** The page is a soft, cool paper colour. Every Braille cell is drawn as raised
  dots with light and shadow, the way embossing looks under a lamp.
- **Amber means a tap.** It is used only for vibration: a dot being felt, the timeline's taps.
- **The product comes first.** The hero is a phone showing the app's real Read screen, in the app's own
  colours (`lib/core/theme/app_theme.dart`), with the live demo running inside it.
- **One typeface.** Atkinson Hyperlegible Next, made by the Braille Institute for readers with low vision.

## Pages

| Page | File |
|---|---|
| Home: phone demo, 3D paper, how one letter feels, the app, training, who it's for, install, story, team | `index.html` |
| 1. The problem | `problem.html` |
| 2. The solution | `solution.html` |
| 3. Who it's for | `audience.html` |
| 4. Why we're doing this | `why.html` |
| 5. What inspired us | `inspiration.html` |
| 6. How it works | `how.html` |
| 7. What we're building | `what.html` |
| 8. The tech stack | `tech.html` |

## Braille animation and 3D

- **Feel it demo**: type a word and the phone on screen plays it dot by dot. On Android in Chrome the
  real phone vibrates (Web Vibration API) with the same timing as the app. The phone on screen buzzes
  with each tap.
- **3D embossed paper** (`assets/js/sheet.js`, three.js r149): the demo word sits on a sheet of paper at real
  Braille proportions under a low raking light that follows the pointer. Each dot lifts and glows as it
  is felt. Chapter numbers are small embossed cards whose dots rise in order as the page opens.
- **3D tilt**: the phone swings into place on load and leans toward the pointer; the big letter h card
  tilts with its dots standing above it.
- **Dot field**: the background is a field of embossed dots that ripple like a vibration from the pointer.
- **Cursor**: a ring follows the pointer and turns into a Braille cell over buttons and links.
- **Chapter numbers and samples** tap their dots in when they scroll into view.

Without WebGL the 3D paper is skipped and the flat cells are shown. With "reduce motion" on, the tilt,
entrances, ripples and cursor are switched off; taps still show, because they are the content.

## Run it

No build step. Open `index.html` in a browser, or serve the folder:

```
npx serve .
```

Fonts come from Google Fonts and three.js from jsDelivr, so the first visit needs a connection.

## Files

```
index.html, problem.html, … tech.html   the nine pages
assets/css/site.css                     all styles (colour tokens at the top)
assets/js/site.js                       dot field, cursor, Braille cells, the demo, 3D tilt
assets/js/sheet.js                      3D embossed paper
assets/img/                             favicon and team photos
```
