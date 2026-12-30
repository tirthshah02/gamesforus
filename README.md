# Games for Us

A small private site of online multiplayer games. One Node server keeps each game's state and pushes updates live over WebSockets (socket.io). Players never receive each other's cards.

## Run locally

```sh
npm install
npm run dev        # http://localhost:3000
npm test
```

The homepage (`/`) lists the games; each game has its own page at `/<id>/`. Open a game in two browser windows, create a room in one and paste the room link into the other.

## Games

- **Least Score**: you're dealt 5 cards. On your turn, throw something, then pick up the top of the deck or one of the cards the last player threw. You can declare whenever you like. You can throw a single card, a pair, four of a kind, a same-suit run of 3 or 5 (ace counts low), or a flush of 5. If your count is the lowest at the table (ties count for you), everyone else gains their count minus yours. If someone is lower, you gain 20 plus the difference between your count and the lowest. Anyone who reaches 100 is out. A = 1, J/Q/K = 10. All of these numbers are in `DEFAULT_OPTIONS` in `server/games/leastcount.js`.

- **Same Word**: everyone writes a word at the same time, then the words are revealed. If they differ, each player thinks of a word that links the words just shown, and you go again until everyone writes the same word. A word that's already been said can't be used again. Matching ignores case, spaces, hyphens, accents and a plural "s" (`T-Shirt` = `tshirt`, `ball` = `balls`).

- **Colour Recall**: a colour shows for 5 seconds, for everyone at once, then hides. Each player rebuilds it from memory with hue, colour and light sliders and locks in; guesses are revealed when everyone has. Each guess scores 0–100 by how close it looks (CIEDE2000 ΔE, `score()` in `server/games/colour.js`). Five colours a game, picked at random but never two that look alike; highest total wins. The reveal names each colour with the closest match from [color-names](https://github.com/meodai/color-names) (32,000 names, MIT, in `server/content/colour-names/`). Can also be played alone.

- **Sweet Spot**: a target hides on a dial between two opposites (say Freezing and Boiling). One player sees it and gives a clue; the others turn the dial, live for everyone, and lock in. Landing in the bands scores 4, 3 or 2. Two or three players play together: seven cards, plus one for each bullseye. With four or more you can split into teams: first to 10, the other team can win a point by picking which side of the needle the target is on, and a bullseye that leaves you behind earns another go. Cards are in `server/content/sweetspot.txt`.

- **Tile for Tile**: a wall of tiles, each with a symbol and a colour, shows for a few seconds, then the tiles fall off. Each player puts them back from memory and locks in; walls are revealed when everyone has. A tile scores half for its symbol and half for its colour, only in the right place, and each wall is marked out of 100. Five walls a game, from 4 tiles on 3×3 to 11 on 5×5 (`LEVELS` in `server/games/tiles.js`); highest total wins. Can also be played alone.

- **Prime Suspect**: a murder mystery on a grid, in the style of Murdoku. Everyone gives one true clue about where they were. Put one person in every row and column; the one alone in a room with the victim is the killer. Play one shared map together (or solo), or race with a map each. Cases are generated on the spot, 5×5 to 8×8, and only used if a solver reaches the single answer by elimination (`server/games/suspect-cases.js`), so there's no list of cases to top up.

- **Fridge Art**: a draw-and-guess game in the style of skribbl.io. One player picks a word and draws it, live for everyone; the rest type guesses. A guess earns 20 to 100 points depending on how fast it was, and the artist earns the average of the guessers' points (so two players always share one score). Letters are given away as time runs down. At the end every drawing goes on the fridge, where it can be saved. The host sets turns, drawing time and their own words. Words are in `server/content/fridge.txt`. The server only passes on pen strokes; `public/games/fridge-paper.js` turns them into pixels itself, so fills look the same on every device.

- **Ballpark**: everyone guesses the same hard-to-know number in secret, in the style of Fermi.gg. You score how many times off you were (half and double are both 2×), capped at 10× a question; lowest average over five questions wins. The guess box does sums (`60 × 24`, `1.5M`). Questions, answers and workings are in `server/content/ballpark.txt`; each browser remembers the ones it has had, so new rooms pick others first.

- **Morse Decode**: learn Morse by racing to decode it. A signal beeps and prints on a paper tape for both players at once; the first right answer scores 50 to 100 points by speed, less for replays, peeking at the chart and wrong tries. The other player then gets 10 seconds to finish for their own progress. Getting 8 of your last 10 rounds right first time unlocks the next level, from eight letters up to phrases. Levels are kept in each player's browser, and races use the highest level both have. In secret messages, players take turns sending each other words and share a score. Letters, levels and timing are in `public/games/morse-code.js`; words are in `server/content/morse.txt`.

- **Codenames Duet**: a co-op word game for exactly two. There are 25 words and each player has a private key with 9 agents and 2 assassins; the keys overlap, making 15 agents and 3 assassins in all. Take turns giving a one-word clue and a number for the agents on your own key while the other guesses. An agent lets you go on, a neutral word ends the turn (it may still be an agent on the other key), and an assassin loses the game. Find everyone in nine turns. The other key only leaves the server when the game is over. Word packs are the JSON files in `server/content/duet/` (`{ "name", "words" }`); rooms use `classic.json` unless the start options name another, such as `{ pack: 'us' }` for `us.json`.

- **Taboo**: say it without saying it. One player gets a word and five banned words, and gets the other to guess it; rounds last a minute, roles swap each round, and you share one score. Hints can be typed, and the buzzer voids the card if one uses the word, part of it, or a banned word in any form (`server/games/taboo-words.js`). Or give them on a call, where guesses are spoken and either player presses "Got it!", and the describer skips the card if a banned word slips out. Skips are unlimited, and the guesser can give up on any card. Cards are in `server/content/taboo.json` and don't repeat until all have been used.

- **Bomb Defusal**: a co-op game for exactly two, on two screens. The Defuser sees a bomb with wires, symbols and keypads on it; the Expert sees only the manual. Solve every module before the timer runs out; a third strike sets it off. Roles swap each round, and every round has a new bomb and a manual with new rules. Both are built from a seed that never leaves the server: the Defuser is sent the bomb without the answers or manual, and the Expert the manual without a word about the bomb. Best times are kept in each player's browser. To add a module, follow `server/games/bomb-modules/index.js`: one server file for the round's rules, generator, solution and manual page, and one in `public/games/bomb/` that draws it.

- **Poker**: no-limit Texas hold'em for up to 8 round an oval table, with play chips only, played as a cash game in the style of Poker Now. Everyone buys in for 1,000 and can buy back in; hands deal themselves, and when the host ends the game whoever is up the most wins (the ledger keeps count). You get 30 seconds a turn plus a time bank, then you check or fold and sit out until you say you're back; the clock is off against bots. Choose "check or fold" or "call any bet" ahead of your turn, and use C, K, F, R and N on a keyboard. When everyone is all in you can run it twice; losing hands stay face down unless shown, one card or both; after a fold you can privately see what was coming. The host can pause, and turn the clock and running it twice on or off, from the menu. The host can add bots to any room, or play alone against them. Bots see only their own cards and the table: they deal out the unknown cards at random many times to estimate their chances, then weigh that against the price of calling (`server/games/poker-bots.js`). Blinds, stacks and timings are at the top of `server/games/poker.js`.

- **Bluff**: the card game also called Cheat, for up to 8, with two decks shuffled together (8 of every rank). Whoever starts puts cards face down and names a rank; going round, everyone adds cards said to be that rank, or passes. Anyone can call bluff on the last cards until the next ones go down: a caught liar takes the pile and the caller starts, a wrong caller takes it and the honest player starts. If everyone passes, the pile leaves the game and the last to play starts again. First to get rid of every card wins, once everyone else has had the chance to call. Two players get 26 cards each and the other 52 stay out, since otherwise each would know the other's hand.

## Adding a game

1. Create `server/games/<id>.js` exporting `id, name, minPlayers, maxPlayers, createGame, act, viewFor`. A game with a clock also exports `deadline` and `tick`; one with fast messages, such as pen strokes, exports `live`; `solo: true` adds a "Play by yourself" button to a game that otherwise needs two. A game with a list of cards or words sets `remembers: true`: `createGame` then gets a third argument, the room's memory (`server/memory.js`). Take cards from `memory.deck(list)` and call `memory.mark(text)` when each one is finished and no longer secret, and players get ones they haven't had, even in a new room. Each browser keeps its own list, so there's no database.
2. Register it in `GAMES` in `server/index.js`.
3. Create `public/games/<id>.js` defining `window.GameUIs[<id>].render(root, room, send)`.
4. Copy `public/leastcount/index.html` to `public/<id>/index.html`, set `data-game="<id>"` on `<body>`, swap the title and the game script tag.
5. In `public/index.html`, turn one of the face-down cards into a link to `/<id>/`, using the Least Score card as the pattern. Homepage styles and motion are in `public/home.css` and `public/home.js`; keep a new game's own look in its own stylesheet, as Same Word does.

## Notes

Rooms live in memory, so restarting the server ends any game in progress.
