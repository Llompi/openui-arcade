/**
 * Portable 4-act 1280x800 Playwright demo recorder for OpenUI Arcade.
 * Requires Playwright (resolved via PLAYWRIGHT_PATH env var or local node_modules).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const VIEWPORT = { width: 1280, height: 800 };

function parseCliArgs(argv) {
  const opts = {
    outDir: path.resolve('./demo-out'),
    apiTarget: 'http://127.0.0.1:3456',
    port: 5182,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out-dir') {
      const val = argv[++i];
      if (!val) throw new Error('Missing value for --out-dir');
      opts.outDir = path.resolve(val);
    } else if (arg === '--api-target') {
      const val = argv[++i];
      if (!val) throw new Error('Missing value for --api-target');
      opts.apiTarget = val;
    } else if (arg === '--port') {
      opts.port = Number(argv[++i]);
    } else {
      throw new Error(`Unknown CLI flag: ${arg}`);
    }
  }
  if (!Number.isInteger(opts.port) || opts.port < 1024 || opts.port > 65535) {
    throw new Error(`Invalid --port: ${opts.port}`);
  }
  return opts;
}

function loadPlaywright() {
  const req = createRequire(import.meta.url);
  const target = process.env.PLAYWRIGHT_PATH?.trim() || 'playwright';
  try {
    return req(target);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Failed to load Playwright from "${target}". Install playwright or set PLAYWRIGHT_PATH. (${detail})`,
    );
  }
}

function findChromeFallback() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}

async function launchChromium(pw) {
  try {
    return await pw.chromium.launch({ headless: true });
  } catch (err) {
    const fallback = findChromeFallback();
    if (!fallback) throw err;
    return await pw.chromium.launch({ headless: true, executablePath: fallback });
  }
}

async function getCode(page) {
  return (await page.locator('#openui-stream-code').textContent()) || '';
}

async function waitForBadgeOk(page, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const txt = ((await page.locator('#parse-badge').textContent()) || '').trim();
    if (/OK|ERR/.test(txt) && !/STREAMING/i.test(txt)) {
      await page.waitForTimeout(150);
      return txt;
    }
    await page.waitForTimeout(90);
  }
  return 'TIMEOUT';
}

function parseSlotMeta(code) {
  const line = code.split('\n').find((l) => l.startsWith('slotBoard = SlotBoard(')) || '';
  const slots = [];
  const rx = /\{id: "([^"]+)",[^}]*?highlighted: (true|false)/g;
  let match;
  while ((match = rx.exec(line)) !== null) {
    slots.push({ id: match[1], highlighted: match[2] === 'true' });
  }
  return slots;
}

function parseDiceMeta(code) {
  const line = code.split('\n').find((l) => l.startsWith('diceTray = DiceTray(')) || '';
  const dice = [];
  const rx = /\{sides: (\d+), value: (\d+), used: (true|false)/g;
  let match;
  while ((match = rx.exec(line)) !== null) {
    dice.push({
      sides: Number(match[1]),
      value: Number(match[2]),
      used: match[3] === 'true',
    });
  }
  const selMatch = line.match(/,\s*(\d+)\)\s*$/);
  return {
    dice,
    selectedIndex: selMatch ? Number(selMatch[1]) : 0,
  };
}

function computeCanvasMetrics(cBox) {
  const marginX = Math.max(18, Math.round(cBox.width * 0.05));
  const marginY = Math.max(18, Math.round(cBox.height * 0.06));
  const overlayW = Math.min(760, Math.max(240, cBox.width - marginX * 2));
  const overlayX = Math.round((cBox.width - overlayW) / 2);
  const overlayY = marginY;
  const pad = 16;
  const innerX = overlayX + pad;
  const innerY = overlayY + pad;
  const innerW = Math.max(120, overlayW - pad * 2 - 12);
  return { cBox, overlayX, overlayY, overlayW, innerX, innerY, innerW };
}

function getCombatCoordinates(m, slotCount) {
  const { cBox, innerX, innerY, innerW } = m;
  // root Stack gap = 6: combatHdr (~42 avg) + enemyHp (36) + heroRow (36) + chamber (74)
  const slotsTitleY = innerY + 42 + 6 + 36 + 6 + 36 + 6 + 74 + 6;
  const slotsStartY = slotsTitleY + 20;
  const slotGap = 8;
  const slotW = Math.floor((innerW - slotGap) / 2);
  const slotH = 62;
  const rows = Math.max(1, Math.ceil(slotCount / 2));
  const slotsBottomY = slotsStartY + rows * slotH + (rows - 1) * slotGap;

  const slotPoints = {};
  const slotIds = ['firebrand', 'buckler', 'coin_amp', 'jam', 'odd_fang'];
  for (let i = 0; i < Math.min(slotCount, slotIds.length); i += 1) {
    const r = Math.floor(i / 2);
    const c = i % 2;
    slotPoints[slotIds[i]] = {
      x: cBox.x + innerX + c * (slotW + slotGap) + slotW * 0.5,
      y: cBox.y + slotsStartY + r * (slotH + slotGap) + slotH * 0.52,
    };
  }

  const diceBoxY = slotsBottomY + 10;
  const dieCenterY = cBox.y + diceBoxY + 30 + 18;
  const dieCenterX = (idx) => cBox.x + innerX + 10 + 18 + idx * (36 + 8);

  // measureDiceTrayHeight = 34 + rows*48 + 8 = 90 + gap 6 -> endBtn height 32
  const diceBoxH = 90;
  const endBtnY = cBox.y + diceBoxY + diceBoxH + 10 + 16;
  const endBtnX = cBox.x + innerX + 115;

  return { slotPoints, dieCenterX, dieCenterY, endBtnX, endBtnY };
}

async function installDemoOverlay(page) {
  await page.addInitScript(() => {
    window.addEventListener('DOMContentLoaded', () => {
      if (document.getElementById('demo-cursor')) return;
      const style = document.createElement('style');
      style.textContent = `
        #demo-cursor {
          position: fixed;
          width: 18px;
          height: 18px;
          margin: -9px 0 0 -9px;
          border-radius: 50%;
          border: 2px solid #f4c842;
          background: rgba(244, 200, 66, 0.25);
          box-shadow: 0 0 12px rgba(244, 200, 66, 0.85);
          pointer-events: none;
          z-index: 99999;
          transform: translate3d(-100px, -100px, 0);
          transition: transform 45ms linear;
        }
        .demo-ripple {
          position: fixed;
          width: 18px;
          height: 18px;
          margin: -9px 0 0 -9px;
          border-radius: 50%;
          border: 2px solid #54d2ff;
          pointer-events: none;
          z-index: 99998;
          animation: demoRippleAnim 420ms ease-out forwards;
        }
        @keyframes demoRippleAnim {
          0% { transform: scale(0.8); opacity: 0.95; }
          100% { transform: scale(2.7); opacity: 0; }
        }
        #demo-caption {
          position: fixed;
          left: 0;
          right: 390px;
          bottom: 0;
          height: 28px;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 0 14px;
          background: rgba(8, 10, 20, 0.96);
          border-top: 1px solid #f4c842;
          color: #f4f1de;
          font-family: 'JetBrains Mono', monospace;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.02em;
          pointer-events: none;
          z-index: 99990;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
      `;
      document.head.appendChild(style);

      const cursor = document.createElement('div');
      cursor.id = 'demo-cursor';
      document.body.appendChild(cursor);

      const caption = document.createElement('div');
      caption.id = 'demo-caption';
      caption.textContent = 'SILICON GAMBIT: 100% OpenUI Lang rendered on Canvas 2D — zero DOM inside the canvas';
      document.body.appendChild(caption);

      document.addEventListener('mousemove', (ev) => {
        cursor.style.transform = `translate3d(${ev.clientX}px, ${ev.clientY}px, 0)`;
      }, true);
      document.addEventListener('mousedown', (ev) => {
        const rip = document.createElement('div');
        rip.className = 'demo-ripple';
        rip.style.left = `${ev.clientX}px`;
        rip.style.top = `${ev.clientY}px`;
        document.body.appendChild(rip);
        window.setTimeout(() => rip.remove(), 450);
      }, true);
    });
  });
}

async function setCaption(page, text) {
  await page.evaluate((msg) => {
    const el = document.getElementById('demo-caption');
    if (el) el.textContent = msg;
  }, text);
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  fs.mkdirSync(opts.outDir, { recursive: true });
  const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');

  const pw = loadPlaywright();
  const viteServer = await createServer({
    root: repoRoot,
    server: {
      host: '127.0.0.1',
      port: opts.port,
      strictPort: true,
      proxy: {
        '/api': {
          target: opts.apiTarget,
          changeOrigin: true,
        },
      },
    },
    logLevel: 'silent',
  });
  await viteServer.listen();
  const baseUrl = `http://127.0.0.1:${opts.port}/`;

  let browser = null;
  let context = null;
  const errors = [];
  const cues = [];
  const actsCompleted = [];
  let liveJevDetected = false;
  let bossMatrixShown = false;
  let spikeCounterShown = false;
  let crossroadsReached = false;

  try {
    browser = await launchChromium(pw);
    context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 1,
      recordVideo: { dir: opts.outDir, size: VIEWPORT },
    });
    const page = await context.newPage();
    await installDemoOverlay(page);

    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (!txt.includes('/api/status')) {
          errors.push(`console.error: ${txt}`);
        }
      }
    });

    const videoStartMs = Date.now();
    const logCue = (kind) => {
      cues.push({
        timeSec: Number(((Date.now() - videoStartMs) / 1000).toFixed(3)),
        kind,
      });
    };

    const glideAndClick = async (x, y, kind = 'click', steps = 15) => {
      await page.mouse.move(x, y, { steps });
      await page.waitForTimeout(85);
      await page.mouse.click(x, y);
      logCue(kind);
    };

    const clickLocator = async (selector, kind = 'click') => {
      const box = await page.locator(selector).boundingBox();
      if (!box) throw new Error(`Missing element for click: ${selector}`);
      await glideAndClick(box.x + box.width / 2, box.y + box.height / 2, kind, 14);
    };

    const clickEndTurn = async (curCoords, cueKind = 'slam') => {
      const before = await getCode(page);
      for (const dy of [0, 14, -14, 28, -28]) {
        await page.mouse.move(curCoords.endBtnX, curCoords.endBtnY + dy, { steps: 10 });
        await page.waitForTimeout(70);
        await page.mouse.click(curCoords.endBtnX, curCoords.endBtnY + dy);
        await page.waitForTimeout(260);
        if ((await getCode(page)) !== before) {
          logCue(cueKind);
          return true;
        }
      }
      return false;
    };

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await setCaption(page, 'OPENUI ARCADE: Live OpenUI Lang streaming directly onto HTML5 Canvas 2D');
    await waitForBadgeOk(page);
    await page.waitForTimeout(950);
    liveJevDetected = ((await page.locator('#mode-pill').textContent()) || '').includes('LIVE');

    const cBox = await page.locator('#arcade-canvas').boundingBox();
    if (!cBox) throw new Error('Missing #arcade-canvas');
    const metrics = computeCanvasMetrics(cBox);

    // ── ACT 1: Instant X Hook — Live Stream, WIDGET DECK, Charts & Themes ──
    await setCaption(page, 'WIDGET DECK: 31 OpenUI components (6 native game widgets) rendered without DOM');
    await clickLocator('[data-encounter="playground"]', 'confirm');
    await waitForBadgeOk(page);
    await page.waitForTimeout(1500);

    // Click FLIP FATE COINS button inside Widget Deck
    await glideAndClick(metrics.cBox.x + metrics.innerX + 170, metrics.cBox.y + metrics.innerY + 575, 'coin', 12);
    await page.waitForTimeout(700);

    // Live edit OpenUI Lang source -> STREAM TO CANVAS
    await setCaption(page, 'Live OpenUI Lang edit + streaming parser straight into Canvas 2D');
    const origText = await page.locator('#playground-input').inputValue();
    await page.locator('#playground-input').fill(origText.replace('SILICON GAMBIT DECK', 'BURN THE CHATBOX!'));
    await clickLocator('#playground-stream-btn', 'confirm');
    await waitForBadgeOk(page);
    await page.waitForTimeout(1500);

    // Show standard OpenUI Charts rendered natively on Canvas 2D (Gauge, LineChart, BarChart)
    await setCaption(page, 'Native Canvas 2D OpenUI charts: Gauge, LineChart & BarChart inside Boss Threat Matrix');
    await page.locator('#playground-preset').selectOption('boss-threat-matrix');
    logCue('confirm');
    await waitForBadgeOk(page);
    bossMatrixShown = (await getCode(page)).includes('LineChart(');
    await page.waitForTimeout(1800);

    // Cycle Themes live
    await setCaption(page, 'Hot-swapped Canvas themes: Cyberpunk CRT -> Pocket DMG -> 16-Bit RPG');
    await page.locator('#theme-select').selectOption('crt');
    logCue('theme');
    await page.waitForTimeout(1400);

    await page.locator('#theme-select').selectOption('dmg');
    logCue('theme');
    await page.waitForTimeout(1400);

    await page.locator('#theme-select').selectOption('rpg16');
    logCue('theme');
    await page.waitForTimeout(450);
    actsCompleted.push('act1-instant-renderer-hook');

    // ── ACT 2: PLAY SILICON GAMBIT — Dynamic SlotBoard & Turn 2 SPIKE COUNTER ──
    await setCaption(page, 'SILICON GAMBIT: Tactile dice-slot roguelike rendered inside the Canvas');
    await clickLocator('[data-encounter="run"]', 'click');
    await waitForBadgeOk(page);
    await page.waitForTimeout(700);

    // Click 1st Tarot card (Solar Ember)
    const openerCardX = metrics.cBox.x + metrics.innerX + metrics.innerW * 0.17;
    for (const dy of [235, 275, 200]) {
      await glideAndClick(openerCardX, metrics.cBox.y + metrics.innerY + dy, 'confirm', 12);
      await page.waitForTimeout(220);
      if ((await getCode(page)).includes('end_turn')) break;
    }
    await waitForBadgeOk(page);
    await setCaption(page, 'Tap rolled dice — SlotBoard lights up playable sockets live');
    await page.waitForTimeout(1100);

    const combatStartCode = await getCode(page);
    const initialSlots = parseSlotMeta(combatStartCode);
    const coords = getCombatCoordinates(metrics, initialSlots.length || 4);
    const initialDice = parseDiceMeta(combatStartCode);

    for (const idx of [1, 2, 0]) {
      if (initialDice.dice[idx] && !initialDice.dice[idx].used) {
        await glideAndClick(coords.dieCenterX(idx), coords.dieCenterY, 'click', 12);
        await page.waitForTimeout(820);
      }
    }

    // Socket remaining unused dice cleanly on Turn 1
    for (let tryDie = 0; tryDie < 3; tryDie += 1) {
      const cNow = await getCode(page);
      const dm = parseDiceMeta(cNow);
      const nextIdx = dm.dice.findIndex((d) => !d.used);
      if (nextIdx < 0) break;
      if (nextIdx !== dm.selectedIndex) {
        await glideAndClick(coords.dieCenterX(nextIdx), coords.dieCenterY, 'click', 10);
        await page.waitForTimeout(160);
      }
      const sm = parseSlotMeta(await getCode(page)).filter((s) => s.highlighted);
      const pick = sm.find((s) => s.id === 'firebrand' || s.id === 'buckler') || sm[0];
      if (pick && coords.slotPoints[pick.id]) {
        await glideAndClick(coords.slotPoints[pick.id].x, coords.slotPoints[pick.id].y, 'slam', 10);
        await page.waitForTimeout(380);
      } else {
        break;
      }
    }

    await setCaption(page, 'Ending turn fires the enemy shell cylinder & reveals defensive stances');
    await clickEndTurn(coords, 'slam');
    await page.waitForTimeout(350);

    for (let turn = 0; turn < 6; turn += 1) {
      const code = await getCode(page);
      if (!code.includes('end_turn')) break;

      if (code.includes('SPIKE COUNTER') && !spikeCounterShown) {
        spikeCounterShown = true;
        logCue('alert');
        await setCaption(page, 'Turn 2 SPIKE COUNTER: attacks reflect 8 HP unless broken with [>=5]!');
        await page.waitForTimeout(2000);
      }

      const curSlots = parseSlotMeta(code);
      const curCoords = getCombatCoordinates(metrics, curSlots.length || 4);
      const curDice = parseDiceMeta(code);
      const spikeActive = code.includes('SPIKE COUNTER') || code.includes('MIRROR CORE');

      for (let idx = 0; idx < curDice.dice.length; idx += 1) {
        const dState = parseDiceMeta(await getCode(page)).dice[idx];
        if (!dState || dState.used) continue;
        await page.mouse.click(curCoords.dieCenterX(idx), curCoords.dieCenterY);
        await page.waitForTimeout(80);
        const sList = parseSlotMeta(await getCode(page)).filter((s) => s.highlighted);
        const prefOrder = spikeActive
          ? ['jam', 'buckler', 'coin_amp']
          : ['jam', 'odd_fang', 'firebrand', 'buckler', 'coin_amp'];
        const chosen = prefOrder.find((id) => sList.some((s) => s.id === id));
        if (chosen && curCoords.slotPoints[chosen]) {
          await glideAndClick(curCoords.slotPoints[chosen].x, curCoords.slotPoints[chosen].y, chosen === 'firebrand' ? 'slam' : 'click', 7);
          await page.waitForTimeout(130);
        }
      }
      if ((await getCode(page)).includes('end_turn')) {
        await clickEndTurn(curCoords, 'slam');
        await page.waitForTimeout(260);
      }
    }
    actsCompleted.push('act2-combat-slots-spike-counter');

    // ── ACT 3: Floor 2 Crossroads + Live JEV SYSTEM-1 DIRECTOR Finale ─────
    const mapCode = await getCode(page);
    if (mapCode.includes('map_pick')) {
      crossroadsReached = true;
      await setCaption(page, 'Floor 2 Crossroads — Jev System-1 adapts to your build live in ~130ms');
      await page.waitForTimeout(1900);
      for (const yOff of [220, 275, 330, 175]) {
        await glideAndClick(metrics.cBox.x + metrics.innerX + metrics.innerW * 0.4, metrics.cBox.y + metrics.innerY + yOff, 'boss', 12);
        await page.waitForTimeout(260);
        if (!(await getCode(page)).includes('map_pick')) break;
      }
      await page.waitForTimeout(1100);
    }

    const jevBox = await page.locator('#jev-telemetry').boundingBox();
    if (jevBox) {
      await page.mouse.move(jevBox.x + jevBox.width * 0.5, jevBox.y + jevBox.height * 0.4, { steps: 14 });
    }
    await setCaption(page, 'github.com/Llompi/openui-arcade  |  llompi.github.io/openui-arcade');
    await page.waitForTimeout(2300);
    actsCompleted.push('act3-crossroads-jev-finale');

    liveJevDetected = liveJevDetected || ((await page.locator('#mode-pill').textContent()) || '').includes('LIVE');
    const durationSec = Number(((Date.now() - videoStartMs) / 1000).toFixed(2));
    const cuesPath = path.join(opts.outDir, 'cues.json');
    fs.writeFileSync(cuesPath, JSON.stringify(cues, null, 2));

    const videoObj = page.video();
    await context.close();
    context = null;

    if (!videoObj) {
      throw new Error('Playwright page.video() returned null');
    }
    const generatedWebm = await videoObj.path();
    const rawVideoPath = path.join(opts.outDir, 'raw-demo.webm');
    fs.copyFileSync(generatedWebm, rawVideoPath);
    if (path.resolve(generatedWebm) !== path.resolve(rawVideoPath) && fs.existsSync(generatedWebm)) {
      fs.unlinkSync(generatedWebm);
    }

    console.log(
      JSON.stringify(
        {
          videoPath: rawVideoPath,
          cuesPath,
          durationSec,
          liveJevDetected,
          bossMatrixShown,
          spikeCounterShown,
          crossroadsReached,
          actsCompleted,
          cuesCount: cues.length,
          errors,
        },
        null,
        2,
      ),
    );
    if (errors.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    if (context) await context.close().catch((err) => console.error('context.close:', err));
    if (browser) await browser.close().catch((err) => console.error('browser.close:', err));
    await viteServer.close().catch((err) => console.error('viteServer.close:', err));
  }
}

await main();
