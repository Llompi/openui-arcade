# 🔥 OPENUI ARCADE — Burn The Chatbox: Silicon Dungeon

**A native HTML5 Canvas 2D pixel-art renderer for OpenUI Lang (`@openuidev/lang-core`) paired with TypeSafe Jev System-1 game AI.**  
Built for **burnthechat.com** — **Renderer (Firestarter) Track**.

> **Zero DOM UI inside the game viewport.** Every RPG panel, 9-slice window, segmented HP bar, radial threat gauge, radar/line/bar chart, tabbed quest board, slider, toggle, text input, and button streams progressively from OpenUI Lang directly onto a 60fps `<canvas>` with CRT scanlines, 8-bit Web Audio chiptune blips, and keyboard/mouse/gamepad navigation.

---

## Why Burn The Chatbox in Video Games?

In modern games, slapping a translucent chat sidebar over a pixel-art dungeon shatters immersion. **OpenUI Arcade** replaces the chatbox with **diegetic, native Canvas 2D interfaces**:

1. **System-1 Decision Engine (Jev via OpenRouter):** Fast, typed `choice`, `score`, and `noul` evaluations (`~typesafe/jev-latest` on `/api/alpha/decisions`, ~290ms) return calibrated probabilities for NPC mood, counter-attack risk, and loot/omen alignment.
2. **System-2 Generative UI (`@openuidev/lang-core`):** An LLM (or offline streaming replay) streams compact OpenUI Lang statements, which `OpenUICanvasRenderer` parses progressively via `createStreamingParser` and renders directly onto HTML5 Canvas 2D.

```mermaid
flowchart LR
  Player["Player Input (WASD / Mouse / Gamepad)"] --> Engine["ArcadeEngine (60fps Dungeon Loop)"]
  Engine -->|"State + Typed Questions"| Jev["TypeSafe Jev (~typesafe/jev-latest)\nPOST openrouter.ai/api/alpha/decisions"]
  Jev -->|"Choice / Score / Noul + Probabilities"| LLM["OpenRouter LLM Stream\nPOST openrouter.ai/api/v1/chat/completions"]
  LLM -->|"Streaming OpenUI Lang Tokens"| Parser["@openuidev/lang-core\ncreateStreamingParser"]
  Parser -->|"ElementNode Tree"| Canvas["OpenUICanvasRenderer\n9-Slice Frames + Charts + HitBoxes"]
  Canvas -->|"8-Bit Token Blips"| Audio["ArcadeAudio (Web Audio API)"]
  Canvas -->|"@GameAction(verb, target, payload)"| Engine
```

---

## Embed `OpenUICanvasRenderer` in Any HTML5 Canvas Game

```ts
import { OpenUICanvasRenderer, arcadeAudio } from './src/renderer/index.ts';

const renderer = new OpenUICanvasRenderer({
  theme: 'rpg16', // 'rpg16' | 'crt' | 'dmg' | 'nes'
  crt: true,
  onAction: (event) => {
    console.log('GameAction:', event.params.verb, event.params.target, event.formState);
  },
  onAudioEvent: (kind) => {
    if (kind === 'blip') arcadeAudio.playTokenBlip();
    if (kind === 'confirm') arcadeAudio.playConfirm();
  },
});

// Stream chunks from an LLM or replay:
renderer.appendChunk('root = Stack([card, btns])\n', false);
renderer.appendChunk('card = Card([hdr, hp], hdr)\n', false);
renderer.appendChunk('hdr = CardHeader("BOSS", "Phase 1", "LIVE")\n', false);
renderer.appendChunk('hp = ProgressBar("HP", 75, 100, 10, "danger", true)\n', false);
renderer.appendChunk('btns = Buttons([Button("STRIKE", @GameAction("strike", "boss", "fire"), "primary")], "row")\n', true);

// Inside your requestAnimationFrame loop:
renderer.render(ctx, { x: 40, y: 40, w: 680, h: 480 }, performance.now());
```

---

## OpenUI Component Coverage (25 Components + Custom `@GameAction`)

| Category | Components | Native Canvas 2D Features |
|---|---|---|
| **Layout** | `Stack`, `Row`, `Card`, `CardHeader`, `Tabs`, `Accordion`, `Divider` | Measured box layout, responsive column wrapping, 9-slice RPG borders, scrollable clipping, interactive tab & accordion state |
| **Display & Telemetry** | `TextContent`, `Badge`, `Tag`, `Callout`, `StatCard`, `ProgressBar`, `Gauge` | Word-wrapped pixel text, tone-colored badges, segmented RPG meters, animated semicircular radial gauge with ticks & needle |
| **Data Visualization** | `Table`, `BarChart`, `LineChart`, `RadarChart` | Zebra-striped pixel tables, grouped bars with legends, progressive line telemetry, multi-ring spider radar |
| **Interactive Controls** | `Button`, `Buttons`, `Slider`, `Toggle`, `Select`, `Input`, `ChoiceList` | Full `<canvas>` hit-testing (pointer, Tab/Arrows/Enter, Gamepad API), canvas-only text entry, `@GameAction` AST/ActionPlan extraction |

---

## Running Locally

### 1. Install & Run (Works Immediately in Offline Streaming Replay Mode)

```bash
npm install
npm run typecheck
npm test
npm run dev
```

Open `http://localhost:5173`. All 3 RPG encounters (**Goblin Black-Market**, **Glitch Dragon Boss Fight**, **Guild Oracle**) and the **Live OpenUI Playground** work out of the box with character-by-character streaming replays and simulated Jev telemetry.

### 2. Enable Live OpenRouter Mode (Jev + Streaming LLM)

Start the API proxy alongside Vite:

```bash
# Terminal 1 (API server on 127.0.0.1:3456)
npm run dev:server

# Terminal 2 (Vite frontend on localhost:5173 with /api proxy)
npm run dev
```

Provide your OpenRouter key via `OPENROUTER_API_KEY` or `~/.openui-arcade/openrouter-key.txt` (re-read per request — no restart required). The top-right status pill automatically flips from **REPLAY MODE** to **LIVE OPENROUTER**.

---

## burnthechat.com Submission Checklist (Firestarter / Renderer Track)

- [x] **Track:** Renderer (Firestarter) — renders OpenUI Lang natively onto HTML5 `<canvas>` (zero DOM UI elements inside the game viewport).
- [x] **Install steps & working example:** Provided above + `npm run dev` launches both playable RPG and interactive OpenUI Lang Playground.
- [x] **OpenUI does real work:** `@openuidev/lang-core` `createLibrary` + `createStreamingParser` + `generateSystemPrompt` power every encounter HUD and playground stream.
- [ ] **Record ~60s demo video:**
  1. Walk the pixel Hero across the Dungeon Arena (WASD) to the Goblin Merchant and press `Space`.
  2. Switch themes live (`16-Bit RPG` → `Cyberpunk CRT` → `Pocket DMG`) while OpenUI streams the shop HUD & haggle slider.
  3. Jump to the Glitch Dragon Boss Fight, inspect Jev System-1 probability bars in the drawer, click **ANALYZE**, and watch the Canvas `RadarChart`, `LineChart`, and `Gauge` animate onto the screen.
  4. Open the **Playground** tab, edit OpenUI Lang live, and click **STREAM TO CANVAS**.
- [ ] **Post on X / LinkedIn:** Tag `@openuidev` with the demo clip and repo link, then submit on `burnthechat.com`.
