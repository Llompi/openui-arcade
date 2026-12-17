# 🔥 OPENUI ARCADE · Burn The Chatbox (`SILICON GAMBIT`)

**A native HTML5 Canvas 2D pixel-art renderer (`OpenUICanvasRenderer`) for OpenUI Lang (`@openuidev/lang-core`) (zero DOM UI inside the game canvas), demonstrated by a 5-floor tactical dice roguelike driven by TypeSafe Jev System-1 (`~typesafe/jev-latest`).**  
Built for **burnthechat.com** · **Renderer (Firestarter) Track**.  
**Live Demo (GitHub Pages):** https://llompi.github.io/openui-arcade/

![Desktop SILICON GAMBIT Combat & Live OpenUI Lang Inspector](docs/screenshots/desktop-silicon-gambit.png)

---

## Spec Conformance (Measured on the Canvas)

Every program goes through `@openuidev/lang-core`'s own runtime, then gets drawn on `<canvas>`. Checked against OpenUI's official 1.0 fixtures (copied unchanged into [`conformance/openui-1.0/`](conformance/openui-1.0/NOTICE.md)):

| Check | Result | Test |
|---|---|---|
| Program cases: parse, stream, edit, evaluate, round-trip, validate | **59 of 59 pass** | `conformance.test.ts` |
| Click and typing cases, run by pressing canvas hitboxes and sending keys | **12 of 12 pass** | `conformance.interactions.test.ts` |
| Every prefix of every program, streamed one character at a time and drawn at phone size, ends equal to a batch parse | **69 of 69 programs pass** | `streaming-every-prefix.test.ts` |
| Each fixture drawn at 390x844 and 1280x800 with no console errors | **pass** | `conformance.test.ts` |
| OpenUI's standard library (`@openuidev/react-ui`): all **82 of 82** components evaluate and draw, streamed and whole, with form values stored in the same shape as React | **pass** | `standard.test.ts` |

`$state`, expressions, `@Set`, `@Reset`, `@Run`, tool calls and form fields all run from canvas clicks and keys. Run it yourself with `npm test`.

---

## Install

```bash
npm install github:Llompi/openui-arcade
```

`npm run check:package` packs the renderer, installs it into an empty project, typechecks against the shipped types and draws a program.

---

## Why Render OpenUI Lang Directly on Canvas 2D?

Most AI game prototypes overlay a translucent React chat sidebar on top of a game canvas. `OpenUICanvasRenderer` renders **31 OpenUI components** directly onto HTML5 `<canvas>` with measured box layout, responsive grids, 9-slice RPG borders, CRT scanlines, 8-bit Web Audio synthesis, and unified pointer / touch / keyboard / Gamepad hit-testing.

```mermaid
flowchart LR
  Player["Player Input (Touch / Mouse / Keyboard / Gamepad)"] --> Engine["ArcadeEngine & SILICON GAMBIT"]
  Engine -->|"Run State + Typed Questions"| Jev["TypeSafe Jev (~typesafe/jev-latest)\nPOST openrouter.ai/api/alpha/decisions"]
  Jev -->|"Choice / Score / Odds + Counters"| Lang["OpenUI Lang Generator\n(@openuidev/lang-core)"]
  Lang -->|"ElementNode Tree (Zero DOM)"| Canvas["OpenUICanvasRenderer\n31 Canvas 2D Components"]
  Canvas -->|"Audio & Events"| Audio["ArcadeAudio (Web Audio API)"]
  Canvas -->|"@GameAction(verb, target, payload)"| Engine
```

---

## Showcase Screenshots

| Live Widget Deck (All 6 Game Widgets Side-by-Side) | Mobile Combat (`390x700`, Zero Scroll) | Turn-2 `SPIKE COUNTER` Alert |
|---|---|---|
| ![Widget Deck Showcase](docs/screenshots/widget-deck.png) | ![Mobile Combat Slots](docs/screenshots/mobile-combat-slots.png) | ![Turn 2 Spike Counter](docs/screenshots/mobile-spike-counter.png) |

---

## Embed `OpenUICanvasRenderer` in Any HTML5 Canvas Game

`src/renderer/` is decoupled from the game demo and ships as the `openui-arcade` package. It exports the library, Zod component schema (`arcadeLibrary`), parser integration, audio synthesizer, and 4 built-in themes (`rpg16`, `crt`, `dmg`, `nes`):

```ts
import { OpenUICanvasRenderer, arcadeAudio } from 'openui-arcade';

const renderer = new OpenUICanvasRenderer({
  theme: 'rpg16', // 'rpg16' | 'crt' | 'dmg' | 'nes'
  crt: true,
  onAction: (event) => {
    console.log('GameAction:', event.params.verb, event.params.target, event.params.payload);
  },
  onAudioEvent: (kind) => {
    if (kind === 'blip') arcadeAudio.playTokenBlip();
    if (kind === 'confirm') arcadeAudio.playConfirm();
  },
});

renderer.appendChunk('root = Stack([hdr, hp], 8)\n', false);
renderer.appendChunk('hdr = CardHeader("VOLT SENTINEL", "Turn 2", "F1/5")\n', false);
renderer.appendChunk('hp = ProgressBar("ENEMY HP", 21, 35, 10, "danger", true)\n', true);

// Call inside requestAnimationFrame:
renderer.render(ctx, { x: 16, y: 16, w: 680, h: 480 }, performance.now());
```

Pass `library` to draw your own component set, and `toolProvider` to answer `Query` and `Mutation` tool calls.

### Draw programs written for OpenUI's standard library

Set `dialect: 'standard'` and the renderer reads OpenUI's standard library, the same 82 components, signatures and `$binding`s as `@openuidev/react-ui`. A program an LLM wrote for the React renderer draws on the canvas unchanged:

```ts
const renderer = new OpenUICanvasRenderer({ dialect: 'standard', onAction: (event) => console.log(event.formState) });
renderer.setSource('root = Card([CardHeader("Party"), PieChart(["Fire", "Ice"], [3, 2], "donut")])', true);
```

`standardLibrary.prompt()` gives the system prompt for it. [`examples/standard-showcase.oui`](examples/standard-showcase.oui) uses every component. A few draw differently from React, on purpose:

- `EditableTable` draws read-only.
- `Modal` draws in place, as a card, rather than over the page. It shows while its `$open` binding is true, and has no X: a button that `@Set`s `$open` to false closes it.
- `DatePicker` is a typed `YYYY-MM-DD` field, so it stores a string where React stores a `Date`.
- Form controls ignore input while the program streams, as React disables them.
- Images draw pixelated. They load with CORS so the host canvas stays readable for screenshots and recording. Before an image loads, or where its server doesn't allow CORS, a picture icon and the alt text stand in. An address still inside an open string is never fetched, so a cut-off address is never requested. A picture already loaded stays on screen while later statements stream.
- `Icon` draws one pixel-font glyph for common Lucide names, and a diamond for the rest.

---

## OpenUI Component Coverage (31 Native Canvas 2D Components, plus all 82 standard ones)

| Category | Components | Native Canvas 2D Features |
|---|---|---|
| **Layout (7)** | `Stack`, `Row`, `Card`, `CardHeader`, `Tabs`, `Accordion`, `Divider` | Measured flow layout, responsive desktop/mobile columns, 9-slice RPG borders, scrollable viewport clipping |
| **Display & Charts (11)** | `TextContent`, `Badge`, `Tag`, `Callout`, `StatCard`, `ProgressBar`, `Gauge`, `Table`, `BarChart`, `LineChart`, `RadarChart` | Pixel word-wrapping, tone pills, segmented bars, radial needle gauge, zebra tables, multi-series charts |
| **Controls (7)** | `Button`, `Buttons`, `Slider`, `Toggle`, `Select`, `Input`, `ChoiceList` | Full `<canvas>` hit-testing (`mouse`, `touch`, `Tab/Arrows/Enter`, Gamepad API), native `<canvas>` text entry, `@GameAction` dispatch |
| **Game & Chance Widgets (6)** | `SlotBoard`, `ChamberRack`, `TarotHand`, `DiceTray`, `CoinFlip`, `SkullTrack` | Dynamic playable vs locked die sockets with live outcome pills, Live/Blank cylinder telemetry, upright/reversed Tarot cards, multi-die `d6`/`d8`/`d10` pools, Edge coins, Skull escalation |

---

## `SILICON GAMBIT` Gameplay & Jev-on-Jev Adaptation

1. **Draft an Opening Pact (Turn 1):** Pick **Solar Ember** (Attack + shell peek), **Iron Fortress** (Defense `[<=5]` + `+6 Max HP`), or **Loaded Pip** (First die `+2`).
2. **Tactical Dice-Slot Combat (Floors 1, 3, 5):** Roll dice into competing sockets (`FIREBRAND`, `BUCKLER`, `COIN AMP`, reusable `JAM / BREAK [>=5]`, unlockable `DRAIN FANG [ODD]`) while reading enemy stances (`SPIKE COUNTER` reflection, `SHIELD BREACH`, `MIRROR CORE`) and cylinder counts.
3. **Branching Crossroads (Floors 2 & 4):** Choose between **Dealer's Shell Table**, **Arcana Shrine** (upright vs cursed reversed Tarot), **Goblin Coin Booth**, **Blood Skull Gate** (`-6 Max HP` for `+65g` & Cursed `d10`), or **Cursed Chest Vault** (`Vault Mimic` + Relic drop).
4. **Recursive Jev Adaptation:** On Floor 4, Jev evaluates your slot bias, greed, and skulls (`~typesafe/jev-latest` measured live at `179ms`, `$0.000022`/decision in proxy mode, or offline deterministic fallback when running purely static) and mutates **Glitch Wyrm** (`Anti-Even Firewall`, `Siphon Matrix`, or `Loaded Barrel`).

---

## Quick Start

### Offline / Static Frontend (Works Immediately with No API Key)

```bash
npm install
npm run typecheck
npm test
npm run dev
```

Open `http://localhost:5173`. The full game and `WIDGET DECK` playground run locally with `OFFLINE JEV`. `npm run build` outputs a standalone static bundle in `dist/`, deployed via [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) to https://llompi.github.io/openui-arcade/ (and hostable on Vercel, Cloudflare Pages, or Netlify).

### Live OpenRouter Mode (Jev System-1 Decisions + Streaming OpenUI)

```bash
# Terminal 1 (API server on 127.0.0.1:3456)
npm run dev:server

# Terminal 2 (Vite frontend on 5173 with /api proxy)
npm run dev
```

Set `OPENROUTER_API_KEY` or place your key in `~/.openui-arcade/openrouter-key.txt` (read per request; never committed to git). When active, the status badge switches from **OFFLINE JEV** to **LIVE OPENROUTER**.

The API server answers only the game page on this laptop (`http://localhost:5173`, or `:4173` for `vite preview`), so another site, or another local dev server, open in your browser can't spend your key. It always writes with its own model (`OPENUI_MODEL`, default `deepseek/deepseek-v4.1-flash`). `npm run test:server` checks both.

---

## Measured Verification (`npm test` / `npm run build`)

- `npm run typecheck`: `tsc --noEmit` passes with `0` errors.
- `npx vitest run`: `19` test files, `297` tests passing, including the OpenUI conformance suites above, a 240-run (`60 seeds × 4 bots`) balance & anti-smash suite (`gambit-balance.test.ts`), widget viewport invariants (`fate-widgets.test.ts`, `visual-invariants.test.ts`), and the comment/catch quality guard (`quality-guard.test.ts`).
- `npm run build`: transforms `91` modules into `dist/` via Vite (`tsc --noEmit && vite build`).
- `npm run check:package`: the packed renderer installs, typechecks and draws in an empty project.

---

## Demo Recording Shot List (~60s for `burnthechat.com`)

1. **0–12s (`PLAY` Opener -> Combat):** Start `SILICON GAMBIT`, pick a Tarot card, select different dice in `ROLLED DICE POOL`, and show how `SlotBoard` dynamically lights up playable sockets with live damage/shield pills while `OPENUI LANG STREAM` updates live beside the canvas.
2. **12–28s (Stances & Crossroads):** Hit `END TURN` into Turn 2 `SPIKE COUNTER`, show the red `! HIT (-8HP)` warning and break it with `[>=5] JAM / BREAK`, then enter Floor 2's **Dealer Shell Table** / **Arcana Shrine**.
3. **28–42s (`WIDGET DECK` Live Edit + Themes):** Click `WIDGET DECK` to show all 6 custom game widgets side-by-side, edit the header text in `LIVE OPENUI PLAYGROUND`, click `STREAM TO CANVAS`, and cycle themes (`16-Bit RPG` → `Cyberpunk CRT` → `Pocket DMG`).
4. **42–60s (`JEV SYSTEM-1 DIRECTOR`):** Show live Jev probability bars (`mutation`, `escalation`, `reverse_next`) alongside Floor 4 `JEV BOSS ADAPTATION`.

---

## License

[MIT](LICENSE)
