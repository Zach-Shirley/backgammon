# Backgammon

Play: https://zach-shirley.github.io/backgammon/

Backgammon against three levels of bot, or two players on one screen. It runs in the browser on phones and computers, and the game is saved as you go.

- Full rules: both dice must be used when possible, the bar, bearing off, gammons and backgammons.
- Legal moves light up, and you can undo until you end your turn.
- Optional doubling cube, off by default.
- The board turns upright on a phone held upright.

There is no build step. Serve the folder with any web server, for example `python -m http.server`.

- `npm test` runs the rules tests.
- `node test/arena.mjs hard easy 100` plays two bot levels against each other.
- `node test/beginner.mjs easy 200` plays a simple, careful beginner against a bot level.
- `node train/train.mjs 25` retrains the bot. It learned by playing itself; the result is `js/weights.js`.

The bots see only the board and the dice already rolled.

All rights reserved; source is public to read.
