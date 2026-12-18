# صراع المعرفة

Arabic trivia conquest on a world map, for 2 to 4 players. Built with React Native (Expo SDK 58, TypeScript).
Based on the Saif Almarifa technical specification.

## Run it

Needs Node 22 or newer.

```bash
npm install
npx expo start        # scan the QR code with Expo Go, or press w for the browser
npm run server        # second terminal: live matches, friend rooms, leaderboards
```

- **Against bots** works with no server and no internet.
- **Playing with friends** needs the server (below). The app takes the server address from the Expo
  dev server; change it under الإعدادات if needed (`ws://<computer-ip>:8787`).
- If Expo Go refuses the project because of its SDK version, use `npm run web`, or build it with
  `npx expo run:android` (needs Android Studio) / `npx expo run:ios` (needs a Mac).
- Right-to-left layout takes full effect after the first restart of a native build.

```bash
npm test              # rules, 600 bot matches of 2, 3 and 4 players, server matches and rooms
npm run typecheck
npm run build:web     # the game as a web page in web-dist/ (the server serves it)
npm run serve         # build and run game + server together on http://localhost:8787
npm run build:map     # redraws src/data/worldShapes.ts from Natural Earth (only if you change the map)
```

## Put it on the internet (play without your computer)

The game also runs as a web page. One small server hosts **both** the page and the matches, so there is nothing to
keep running on your computer: friends open a link in the phone's browser, no app or Expo Go needed.

1. Put the project in a GitHub repository (free, private is fine): *New repository* → *uploading an existing file* →
   drag in everything from the unzipped folder.
2. On [render.com](https://render.com) sign in with GitHub → **New +** → **Blueprint** → pick the repository → **Apply**.
   (Or **New +** → **Web Service** → the repository → language **Docker** → instance type **Free**.)
3. Wait for the first build (5 to 10 minutes). Render gives you an address like `https://saraa-almarifa-xxxx.onrender.com`.
4. Open that address on your phone. **مع الأصدقاء** → **أنشئ غرفة** → **شارك**. A friend taps the link: the game opens in
   their browser on the join screen with the room filled in, and one tap on **انضم** puts them in.

Notes on the free plan:

- The server **falls asleep after about 15 minutes with nobody on it**; the next person to open the page waits up to a
  minute while it wakes. Rooms that were waiting are lost when it sleeps. A running match keeps it awake.
- There is no disk, so the **online leaderboard resets** when the server restarts. Each player's level, gold and skills
  are kept in their own phone's browser storage (clearing the browser's data resets them).
- The address is public and the server has no rate limiting or accounts. Fine for friends; harden it before strangers
  find it.

The `Dockerfile` is generic, so the same thing works on Fly.io, Railway, Google Cloud Run or any server with Docker
(`docker build -t saraa . && docker run -p 8787:8787 saraa`). To run it yourself without Docker:
`npm install && npm run serve`, then open `http://localhost:8787`.

Want a real installed app instead of a web page? Build the native app against your hosted server, for example
`EXPO_PUBLIC_SERVER_URL=wss://your-address npx eas build` (needs an Expo account; iPhone installs need an Apple developer account).

## The mobile app (plays together with the web version)

The web page and the phone app are the same game and talk to the same server, so a room can mix both: someone on
the web page and someone on the Android app, in the same match. Only one server is needed; the one from the section
above is enough.

**Android (installable file, free Expo account):**

1. Open `app.json` and put your server's address in `extra.serverUrl`, with `wss://` instead of `https://`:
   `"serverUrl": "wss://saraa-almarifa-xxxx.onrender.com"`. (You can also leave it empty and type the address once
   under الإعدادات in the app.)
2. In a terminal in the project folder: `npx eas-cli login`, then `npx eas-cli init` (answer yes), then
   `npm run app:android`.
3. After a few minutes of cloud building you get a link to an `.apk` file. Send it to friends; on Android they open it
   and allow "install unknown apps" once. No computer is needed to play afterwards.

**iPhone:** installing outside the App Store needs a paid Apple developer account (about 99 USD a year): then
`npx eas-cli build --platform ios --profile production`, and TestFlight or the App Store. Without it, iPhone users
open the web page in Safari and use Share → **Add to Home Screen**.

Joining never needs configuring: when a friend pastes an invitation link into the app (**مع الأصدقاء** → **انضم إلى غرفة**),
the link itself tells the app which server to use. The app also stays in step with the server: after you change the
rules or questions, rebuild the web version and the apps together.

## Test on your own Wi-Fi first (Expo Go)

1. On the computer: `npm install`, then in two terminals `npm run server` and `npx expo start`.
2. Everyone installs **Expo Go** (App Store / Google Play), joins the same Wi-Fi as the computer, and scans the
   QR code (Android: inside Expo Go; iPhone: with the Camera app).
3. You: **مع الأصدقاء** → pick the format → **أنشئ غرفة** → **شارك**. Friends: **مع الأصدقاء** → paste the link or
   type the code → **انضم**. (In Expo Go the invitation page's "open the game" button cannot launch the app; pasting
   works. The button works in a real build.)
4. If the phone says it cannot reach the server: allow ports 8081 and 8787 through the computer's firewall, or set the
   address by hand under الإعدادات: `ws://<computer's Wi-Fi address>:8787`.

Friends who are not on your Wi-Fi: use the internet setup above instead.

## Playing with friends

Home → **مع الأصدقاء**.

1. **Create a room.** Pick the format: **1 ضد 1** (2 players), **1 ضد 2** (3 players) or **1 ضد 3** (4 players).
   You get a five-letter code and an invitation link such as `http://192.168.1.20:8787/j/KZX8W`.
   Copy it or use **شارك** to send it from WhatsApp, Messenger, etc.
2. **Join.** On the hosted web version your friend just taps the link: the game opens on the join screen with the
   room filled in. Otherwise they paste the link (or the code) into **انضم إلى غرفة**. (In a native build the link
   can also open the app through `saraa://join/KZX8W`.)
3. **Start.** The room owner can change the format while waiting. Any seat left empty is filled by a
   bot when the owner presses **ابدأ المباراة**. Everyone plays for themselves; first place wins.

The link carries the server's address, so it works for anyone who can reach that server: on your own Wi-Fi with a
local server, or from anywhere once the game is on the internet (above).

### Custom party

Home → **غرفة مخصصة**. The host chooses:

- **Topic**: منوّعة (everything), جغرافيا, تاريخ, علوم وتقنية, ثقافة وأدب or رياضة. Every question of the match, from
  the castle question to the last tiebreaker, comes from that topic (each has 38+ estimation and 75+ multiple-choice
  questions). A long match can use more questions than a topic holds; the few extra then come from other topics rather
  than repeating one.
- **Players**: 2, 3 or 4 (empty seats are filled by bots).
- **Capture rounds**: 3 to 7 questions before the battle. Seven fill the whole map; fewer leave some land neutral. If the
  empires end up apart, a player with no neighbour to attack may strike any enemy land that is not a castle.
- **Open or closed**: an open room appears under **غرف مفتوحة الآن** on that screen for anyone to join with one tap (it
  leaves the list when full, closed, or started). A closed room is only for people who have its code or link. Both
  kinds always have a code and a link.

The host can change all of this in the room while waiting (**عدّل الإعدادات**). The server enforces the limits whatever the
client sends (`room_config`, `list_rooms` in `src/game/protocol.ts`).

## The game

- **Map**: 22 territories drawn from a real world map (Natural Earth), with land borders and sea
  crossings. The whole map is on screen at rest and there are no zoom buttons or pinch gestures; tap a lit territory
  or its marker, or pick from the list under the map.
- **Camera** (battle phase): when an attack target is chosen the land is marked with a pulsing ring, the map eases in
  on it ("a bit": 1.8x), and the question opens once the camera has arrived. The map does not show the verdict while
  the question is open. When the question is over the camera eases back out, and if the land changed hands it fades
  into the winner's color with a short white glint. With reduced motion (phone setting) or the Settings switch off,
  the camera and the fade are skipped and the question opens at once.
- **Castles** (the opening of every match): one estimation question for everyone. The closest answer builds their
  castle first, anywhere on the map, then the second, and so on (ties go to the fastest). A castle cannot go on, or
  right next to, another castle, and a player who does not choose in time gets a legal spot. Each castle has 3 towers
  and is worth 1000 points.
- **Capture**: estimation questions follow one another until the map is full (6 or 7 of them, at most 7, after the castle question). Each one
  hands out 3 lands by closeness, the fastest breaking ties (a player may only take a free land that borders land
  they already hold, by land or sea crossing, so empires spread out from their castle and never jump; a player hemmed in
  on every side hands the pick to the next player down the ranking): 2 players: the closest picks 2 and the other 1;
  3 players: 2, 1, 0; 4 players: 2, 1, 0, 0 (the last ones get nothing from that question).
- **Battle**: 3 rounds of 4 attacks, taking turns. An attack is a multiple-choice duel; a castle that loses
  all three towers falls. The match ends when one player is left standing.
- **Gold** (the game's money) is earned at the end of a match (120 / 80 / 50 / 30 by place, +20 per tower
  you destroyed) and spent on skills, either in the **متجر** or in the middle of a match:

| Skill | Price | Effect |
|---|---|---|
| حذف إجابتين | 60 | Removes two wrong answers |
| تجميد الوقت | 50 | +5 seconds in a duel, a range hint on an estimation question |
| سؤال الجمهور | 80 | Shows how an imaginary audience would vote (it can be wrong on hard questions) |
| التهديف | 120 | Attack any opposing territory, even a far one (not castles) |
| بناء الحصن | 150 | A shield on your territory or castle that absorbs one successful attack |

  A skill you own is used for free; if you have none, the button shows its price and buying it takes the
  gold on the spot. New players start with 300 gold.

## Layout

| Path | What is in it |
|---|---|
| `src/engine/` | All the rules. Pure TypeScript, run by both the app and the server |
| `src/data/questions.ts` | 510 multiple-choice and 204 estimation questions. The **first** option is the correct one. Append new rows at the END of each list so ids stay stable; `npm test` checks every row |
| `src/data/worldShapes.ts` | Generated country outlines for the 22 territories |
| `assets/video/`, `scripts/backdrop/` | The home-screen background clip and the scene that draws it |
| `src/screens/`, `src/ui/` | Screens, map, question card |
| `src/game/` | Offline and online match hosts, the WebSocket protocol, invitation-link helpers |
| `server/` | Authoritative server: matchmaking by format, bot backfill, friend rooms, reconnect, leaderboards, and it serves the web build of the game (`static.ts`) |
| `Dockerfile`, `render.yaml`, `scripts/build-server.mjs` | One-container deployment: the web build plus the bundled server |

## Background video

The home screen has a looping, silent world-map clip behind it (`assets/video/backdrop.mp4`). It turns into a still
picture when the phone asks to reduce motion or data saver is on, and players can switch it off under الإعدادات.
The clip is drawn from the game's own map (`scripts/backdrop/render.py`). To use a clip made with Higgsfield or any
other tool instead, follow `assets/video/README.md`: it has a prompt, the ffmpeg line and the two files to replace.

## Choices made where the specification was silent

Change any of these if you had something else in mind.

| Topic | What the game does |
|---|---|
| "1 vs 1 / 1 vs 2 / 1 vs 3" | Read as 2 / 3 / 4 players, each playing for themselves, not teams |
| Attacks in a round | Go round the table; with 3 players the 4th goes back to the first, so everyone gets the same number |
| Both duellists wrong | The defender holds and gets +100 |
| Fallen castle | Becomes a normal territory worth 1000; the other lands become 300 |
| Opponent-level XP bonus | Average level of the players you beat ÷ your level, at most 2 |
| Level curve | 300 XP for level 2, then 200 more per level |
| Skills and levels | Any skill can be used from the start if you own it or can pay; level-ups still give free skills |
| Gold amounts and prices | The table above; 2-player matches pay 120 / 50 |
| Badges | Invincible: win without losing land. Undefeated: every 5 matches in a row not last. World champion: a win. Artillery: a tower destroyed. XP slayer: 700+ XP in a match. XP collector: every 1000 XP |
| Weekly chests | 5, plus 1 per 500 weekly XP, at most 15. Week starts Wednesday 00:00 UTC |
| Time freeze / Sage | One item: +5 s in a duel, a range hint on an estimation question |
| Browser preview | The preview has no server, so "create a room" there runs a local lobby with bots |

## Before you release it

- **Not yet tried on a real phone.** It was played through in a browser at phone sizes, two browsers played
  a full room through the server, and the Android and iOS bundles compile. The share sheet, deep links
  (`saraa://`) and haptics only exist on a device.
- **No accounts.** Progress and gold are saved on the phone. The server decides answers, timing, scores and
  the online leaderboard, but trusts the level, gold, skill counts and streaks the phone reports, so a
  modified app could give itself gold. Real money or prizes need accounts and server-side balances first.
- **Server**: leaderboards live in one JSON file (it resets on hosts without a disk). Use `wss://` / `https://`
  (hosts like Render do this for you); release builds on phones block plain `ws://`. A separately hosted native app
  needs `EXPO_PUBLIC_SERVER_URL` set at build time.
- **Questions**: 714 now (geography, history, science, culture, sports); keep adding, and have someone who knows each field check them. Every fact is a timeless one; avoid records and "current" holders.
- **Not built**: short and long campaigns, co-op against AI, sound, Facebook sign-in ("friends" are people
  you have shared a room with).
#   s i r a a _ e l _ m a a r i f a  
 