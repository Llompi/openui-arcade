import type { JevDecisionResult, JevQuestionAnswer } from '../renderer/types.ts';
import {
  getAvailableActions,
  getQuestObjective,
  getShopPrices,
  type AvailableActionSpec,
  type GameProgressState,
} from './progression.ts';

export interface ReplayScene {
  id: string;
  encounter: 'merchant' | 'dragon' | 'oracle' | 'playground';
  title: string;
  jev: JevDecisionResult;
  openui: string;
}

function jevDecision(summary: string, answers: Record<string, JevQuestionAnswer>): JevDecisionResult {
  return {
    model: 'typesafe-jev-system-1',
    latencyMs: 42,
    mode: 'replay',
    summary,
    answers,
  };
}

const MERCHANT_INIT = [
  'root = Stack([merchantCard, inventoryCard, actionRow], 10)',
  'merchantCard = Card([mcall], mhdr)',
  'mhdr = CardHeader("GOBLIN BLACK-MARKET", "Floor 2 :: Back-Alley Bazaar", "LIVE")',
  'mcall = Callout("DEAL OR NO DEAL", "Grix grins, gold-first, no refunds.", "warning")',
  'inventoryCard = Card([invTitle, invTable], null)',
  'invTitle = TextContent("WARES ON OFFER", "subtitle")',
  'invTable = Table(cols, rows, "Black-Market Stock")',
  'cols = [{key: "item", label: "Item"}, {key: "price", label: "Price", align: "right"}, {key: "stock", label: "Stock", align: "right"}]',
  'rows = [{item: "Health Potion", price: 30, stock: 5}, {item: "+1 Rusty Dagger", price: 45, stock: 1}, {item: "Smoke Bomb", price: 15, stock: 8}, {item: "Dragon Ward", price: 120, stock: 2}]',
  'actionRow = Buttons([buyBtn, haggleBtn, leaveBtn], "row")',
  'buyBtn = Button("BUY POTION (30g)", @GameAction("buy", "health-potion", "30"), "primary")',
  'haggleBtn = Button("HAGGLE", @GameAction("haggle", "grix", "bid"), "secondary")',
  'leaveBtn = Button("LEAVE", @GameAction("leave", "merchant", "none"), "ghost")',
].join('\n');

const MERCHANT_HAGGLE = [
  'root = Stack([haggleCard, priceCard, offerRow, actionRow], 10)',
  'haggleCard = Card([hcall], hhdr)',
  'hhdr = CardHeader("HAGGLE PROTOCOL", "Grix squints at your purse", "TALK")',
  'hcall = Callout("NEGOTIATION", "He will not drop below 22g. Push your luck.", "warning")',
  'priceCard = Card([pcTitle, pc], null)',
  'pcTitle = TextContent("PRICE COMPARISON", "subtitle")',
  'pc = BarChart(["Grix", "Town", "Caravan"], [{label: "Potion (g)", values: [30, 42, 38]}, {label: "Your bid (g)", values: [22, 22, 22]}], "PER POTION", 50)',
  'offerRow = Row([bidSlider, customInput], 10)',
  'bidSlider = Slider("bid", "Your Bid (g)", 10, 60, 2, 24)',
  'customInput = Input("custom-offer", "Custom Offer", "e.g. 3 for 70g", "25g")',
  'actionRow = Buttons([confirmBtn, buyBtn, leaveBtn], "row")',
  'confirmBtn = Button("CONFIRM BID", @GameAction("haggle", "grix", "confirm"), "primary")',
  'buyBtn = Button("BUY AT 30g", @GameAction("buy", "health-potion", "30"), "secondary")',
  'leaveBtn = Button("LEAVE", @GameAction("leave", "merchant", "none"), "ghost")',
].join('\n');

const MERCHANT_BUY = [
  'root = Stack([receiptCard, totalsRow, actionRow], 10)',
  'receiptCard = Card([rcall, lootTable], rhdr)',
  'rhdr = CardHeader("PURCHASE COMPLETE", "Grix pockets your gold", "SOLD")',
  'rcall = Callout("DEAL SEALED", "Health Potion acquired. No refunds, no take-backs.", "success")',
  'lootTable = Table(lCols, lRows, "Your Loot")',
  'lCols = [{key: "item", label: "Item"}, {key: "qty", label: "Qty", align: "right"}, {key: "cost", label: "Cost", align: "right"}]',
  'lRows = [{item: "Health Potion", qty: 1, cost: "30g"}, {item: "Smoke Bomb", qty: 2, cost: "30g"}]',
  'totalsRow = Row([goldStat, spentStat], 10)',
  'goldStat = StatCard("GOLD LEFT", "115g", "-60g", "warning")',
  'spentStat = StatCard("SPENT", "60g", "2 items", "accent")',
  'actionRow = Buttons([moreBtn, haggleBtn, leaveBtn], "row")',
  'moreBtn = Button("BUY MORE", @GameAction("buy", "health-potion", "30"), "primary")',
  'haggleBtn = Button("HAGGLE AGAIN", @GameAction("haggle", "grix", "bid"), "secondary")',
  'leaveBtn = Button("LEAVE", @GameAction("leave", "merchant", "none"), "ghost")',
].join('\n');

const DRAGON_INIT = [
  'root = Stack([bossCard, vitalsRow, actionRow], 10)',
  'bossCard = Card([bcall], bhdr)',
  'bhdr = CardHeader("GLITCH DRAGON", "Boss Fight :: Data-Rot Cavern", "TIER 3")',
  'bcall = Callout("PHASE 1", "Segfault Wyrm online. Watch for counter-attacks.", "danger")',
  'vitalsRow = Row([hpBar, shieldBar], 10)',
  'hpBar = ProgressBar("BOSS HP", 4800, 4800, 12, "danger", true)',
  'shieldBar = ProgressBar("DATA SHIELD", 1200, 1500, 10, "info", true)',
  'actionRow = Buttons([strikeBtn, analyzeBtn, fleeBtn], "row")',
  'strikeBtn = Button("STRIKE", @GameAction("strike", "glitch-dragon", "melee"), "primary")',
  'analyzeBtn = Button("ANALYZE", @GameAction("analyze", "glitch-dragon", "scan"), "secondary")',
  'fleeBtn = Button("FLEE", @GameAction("flee", "glitch-dragon", "none"), "ghost")',
].join('\n');

const DRAGON_STRIKE = [
  'root = Stack([strikeCard, chartCard, actionRow], 10)',
  'strikeCard = Card([dmgCall, hpBar, shieldBar], shdr)',
  'shdr = CardHeader("ACTION RESOLVED", "Melee Strike :: Crit Window", "HIT")',
  'dmgCall = Callout("CRITICAL HIT", "You dealt 642 damage. Boss retaliates for 118.", "success")',
  'hpBar = ProgressBar("BOSS HP", 4158, 4800, 12, "danger", true)',
  'shieldBar = ProgressBar("DATA SHIELD", 900, 1500, 10, "info", true)',
  'chartCard = Card([lcTitle, lc], null)',
  'lcTitle = TextContent("DAMAGE TELEMETRY", "subtitle")',
  'lc = LineChart(["T1", "T2", "T3", "T4", "T5", "T6"], [{label: "Dealt", values: [420, 510, 380, 660, 590, 642]}, {label: "Taken", values: [90, 130, 75, 150, 110, 118]}], "DPS OVER TURNS", 0, 800)',
  'actionRow = Buttons([strikeBtn, analyzeBtn], "row")',
  'strikeBtn = Button("STRIKE AGAIN", @GameAction("strike", "glitch-dragon", "melee"), "primary")',
  'analyzeBtn = Button("ANALYZE", @GameAction("analyze", "glitch-dragon", "scan"), "secondary")',
].join('\n');

const DRAGON_ANALYZE = [
  'root = Stack([intelCard, radarRow, riskGauge, actionRow], 10)',
  'intelCard = Card([ical], ihdr)',
  'ihdr = CardHeader("VULNERABILITY SCAN", "Jev Threat Model :: Live Inference", "INTEL")',
  'ical = Callout("COUNTER-ATTACK RISK", "Glitch Dragon is baiting a parry. Fire pierces its data shield.", "warning")',
  'radarRow = Row([radar, dpsCard], 10)',
  'radar = RadarChart(["Fire", "Ice", "Arcane", "Poison", "Holy", "Void"], [{label: "Boss Resist", values: [2, 7, 5, 8, 6, 3]}], "DAMAGE EFFICACY", 10)',
  'dpsCard = Card([dpsTitle, dpsChart], null)',
  'dpsTitle = TextContent("DPS TELEMETRY", "subtitle")',
  'dpsChart = LineChart(["T1", "T2", "T3", "T4"], [{label: "Fire", values: [300, 410, 520, 690]}, {label: "Ice", values: [120, 140, 160, 150]}], "BY TURN", 0, 800)',
  'riskGauge = Gauge("JEV COUNTER-ATTACK RISK", 74, 0, 100, "%", "danger")',
  'actionRow = Buttons([strikeBtn, guardBtn, fleeBtn], "row")',
  'strikeBtn = Button("FIRE LANCE", @GameAction("strike", "glitch-dragon", "fire"), "primary")',
  'guardBtn = Button("BRACE", @GameAction("guard", "hero", "shield"), "secondary")',
  'fleeBtn = Button("FLEE", @GameAction("flee", "glitch-dragon", "none"), "ghost")',
].join('\n');

const ORACLE_INIT = [
  'root = Stack([boardCard, questsCard, fateRow], 10)',
  'boardCard = Card([ocall], ohdr)',
  'ohdr = CardHeader("GUILD ORACLE", "Quest Board :: Hall of Whispers", "OPEN")',
  'ocall = Callout("THE ORACLE SPEAKS", "Three threads of fate. Choose, or divine your own.", "info")',
  'questsCard = Card([tabs], null)',
  'tabs = Tabs([{label: "Quests", content: questPane}, {label: "Lore", content: lorePane}], 0)',
  'questPane = ChoiceList("quest-choice", [{label: "Slay the Glitch Dragon", value: "slay-dragon", hint: "TIER 3"}, {label: "Recover the Lost Relic", value: "relic", hint: "Stealth"}, {label: "Escort the Salt Caravan", value: "caravan", hint: "Safe"}], @GameAction("accept", "quest", "pick"))',
  'lorePane = Accordion([{title: "On the Glitch Dragon", content: loreA, defaultOpen: true}, {title: "On the Dungeon Floors", content: loreB}])',
  'loreA = TextContent("Born of corrupted save-files, it eats your progress.", "muted")',
  'loreB = TextContent("Each floor rewrites itself. Trust nothing twice.", "muted")',
  'fateRow = Row([fateGauge, trustStat], 10)',
  'fateGauge = Gauge("JEV FATE", 58, 0, 100, "%", "accent")',
  'trustStat = StatCard("GUILD TRUST", "74%", "Rising", "info")',
].join('\n');

const ORACLE_ACCEPT = [
  'root = Stack([acceptedCard, rewardRow, actionRow], 10)',
  'acceptedCard = Card([acall, detailTable], ahdr)',
  'ahdr = CardHeader("QUEST ACCEPTED", "Slay the Glitch Dragon", "ACTIVE")',
  'acall = Callout("BINDING OATH", "The Oracle threads your fate to the hunt.", "success")',
  'detailTable = Table(dCols, dRows, "Contract Terms")',
  'dCols = [{key: "term", label: "Term"}, {key: "value", label: "Value", align: "right"}]',
  'dRows = [{term: "Reward", value: "1200g"}, {term: "Deadline", value: "3 days"}, {term: "Risk", value: "High"}, {term: "Seal", value: "Signed"}]',
  'rewardRow = Row([rStat, fateGauge], 10)',
  'rStat = StatCard("REWARD", "1200g", "+800g vs board", "success")',
  'fateGauge = Gauge("JEV FATE", 66, 0, 100, "%", "accent")',
  'actionRow = Buttons([divineBtn, trackBtn], "row")',
  'divineBtn = Button("DIVINE THE PATH", @GameAction("divine", "oracle", "scry"), "primary")',
  'trackBtn = Button("TRACK QUEST", @GameAction("track", "quest", "slay-dragon"), "secondary")',
].join('\n');

const ORACLE_DIVINE = [
  'root = Stack([divCard, prophecyRow, actionRow], 10)',
  'divCard = Card([dcall, loreAccordion], dhdr)',
  'dhdr = CardHeader("DIVINATION", "Scrying Pool :: Thread Sight", "VISION")',
  'dcall = Callout("PROPHECY", "Fire pierces the wyrm. Strike when the risk gauge dips.", "info")',
  'loreAccordion = Accordion([{title: "Sign of the Flame", content: signA, defaultOpen: true}, {title: "Sign of the Shield", content: signB}])',
  'signA = TextContent("Fire damage ignores its corrupted plating.", "muted")',
  'signB = TextContent("Its data shield reforms every third turn.", "muted")',
  'prophecyRow = Row([fateGauge, riskGauge], 10)',
  'fateGauge = Gauge("JEV FATE", 81, 0, 100, "%", "success")',
  'riskGauge = Gauge("COUNTER RISK", 33, 0, 100, "%", "warning")',
  'actionRow = Buttons([strikeBtn, returnBtn], "row")',
  'strikeBtn = Button("STRIKE NOW", @GameAction("strike", "glitch-dragon", "fire"), "primary")',
  'returnBtn = Button("RETURN TO BOARD", @GameAction("return", "oracle", "board"), "ghost")',
].join('\n');

export const REPLAY_SCENES: Record<string, ReplayScene> = {
  'merchant:init': {
    id: 'merchant:init',
    encounter: 'merchant',
    title: 'Goblin Black-Market Merchant',
    jev: jevDecision('Open the bazaar and offer the standard stock.', {
      approach: { type: 'choice', choice: 'browse', confidence: 0.84, probabilities: { browse: 0.84, haggle: 0.11, leave: 0.05 } },
      risk: { type: 'score', score: 0.22, confidence: 0.78 },
      trust: { type: 'noul', noul: 0.61, confidence: 0.7 },
    }),
    openui: MERCHANT_INIT,
  },
  'merchant:haggle': {
    id: 'merchant:haggle',
    encounter: 'merchant',
    title: 'Goblin Black-Market Merchant - Haggle',
    jev: jevDecision('Push for a discount with a visible bid.', {
      approach: { type: 'choice', choice: 'haggle', confidence: 0.79, probabilities: { haggle: 0.79, buy: 0.15, leave: 0.06 } },
      risk: { type: 'score', score: 0.34, confidence: 0.73 },
      floor: { type: 'score', score: 0.28, confidence: 0.66 },
    }),
    openui: MERCHANT_HAGGLE,
  },
  'merchant:buy': {
    id: 'merchant:buy',
    encounter: 'merchant',
    title: 'Goblin Black-Market Merchant - Purchase',
    jev: jevDecision('Accept the deal and record the purchase.', {
      approach: { type: 'choice', choice: 'buy', confidence: 0.91, probabilities: { buy: 0.91, haggle: 0.07, leave: 0.02 } },
      risk: { type: 'score', score: 0.12, confidence: 0.82 },
      value: { type: 'score', score: 0.74, confidence: 0.75 },
    }),
    openui: MERCHANT_BUY,
  },
  'dragon:init': {
    id: 'dragon:init',
    encounter: 'dragon',
    title: 'Glitch Dragon Boss Fight',
    jev: jevDecision('Engage the boss with full vitals visible.', {
      approach: { type: 'choice', choice: 'strike', confidence: 0.68, probabilities: { strike: 0.68, analyze: 0.25, flee: 0.07 } },
      risk: { type: 'score', score: 0.57, confidence: 0.71 },
      dps: { type: 'score', score: 0.49, confidence: 0.64 },
    }),
    openui: DRAGON_INIT,
  },
  'dragon:strike': {
    id: 'dragon:strike',
    encounter: 'dragon',
    title: 'Glitch Dragon Boss Fight - Strike',
    jev: jevDecision('Resolve a melee strike and replay telemetry.', {
      approach: { type: 'choice', choice: 'strike', confidence: 0.74, probabilities: { strike: 0.74, analyze: 0.18, flee: 0.08 } },
      risk: { type: 'score', score: 0.63, confidence: 0.69 },
      dps: { type: 'score', score: 0.58, confidence: 0.7 },
    }),
    openui: DRAGON_STRIKE,
  },
  'dragon:analyze': {
    id: 'dragon:analyze',
    encounter: 'dragon',
    title: 'Glitch Dragon Boss Fight - Analyze',
    jev: jevDecision('Scan vulnerabilities and predict the counter-attack.', {
      approach: { type: 'choice', choice: 'analyze', confidence: 0.8, probabilities: { analyze: 0.8, strike: 0.14, flee: 0.06 } },
      counterRisk: { type: 'score', score: 0.74, confidence: 0.77 },
      exploit: { type: 'choice', choice: 'fire', confidence: 0.83, probabilities: { fire: 0.83, ice: 0.1, void: 0.07 } },
    }),
    openui: DRAGON_ANALYZE,
  },
  'oracle:init': {
    id: 'oracle:init',
    encounter: 'oracle',
    title: 'Guild Oracle & Quest Board',
    jev: jevDecision('Present quests and lore for the hero to choose.', {
      approach: { type: 'choice', choice: 'browse', confidence: 0.72, probabilities: { browse: 0.72, accept: 0.2, divine: 0.08 } },
      fate: { type: 'noul', noul: 0.58, confidence: 0.68 },
      trust: { type: 'score', score: 0.74, confidence: 0.76 },
    }),
    openui: ORACLE_INIT,
  },
  'oracle:accept': {
    id: 'oracle:accept',
    encounter: 'oracle',
    title: 'Guild Oracle - Quest Accepted',
    jev: jevDecision('Bind the hero to the chosen quest.', {
      approach: { type: 'choice', choice: 'accept', confidence: 0.85, probabilities: { accept: 0.85, browse: 0.1, divine: 0.05 } },
      fate: { type: 'noul', noul: 0.66, confidence: 0.72 },
      risk: { type: 'score', score: 0.61, confidence: 0.7 },
    }),
    openui: ORACLE_ACCEPT,
  },
  'oracle:divine': {
    id: 'oracle:divine',
    encounter: 'oracle',
    title: 'Guild Oracle - Divination',
    jev: jevDecision('Scry the path and surface the counter-risk.', {
      approach: { type: 'choice', choice: 'divine', confidence: 0.81, probabilities: { divine: 0.81, accept: 0.12, browse: 0.07 } },
      fate: { type: 'noul', noul: 0.81, confidence: 0.79 },
      counterRisk: { type: 'score', score: 0.33, confidence: 0.74 },
    }),
    openui: ORACLE_DIVINE,
  },
};

const HERO_TELEMETRY_HUD = [
  'root = Stack([hudRow, vitalsRow, attrCard, badgeRow], 10)',
  'hudRow = Row([goldStat, threatStat, fateStat], 10)',
  'goldStat = StatCard("GOLD", "145g", "+25g", "accent")',
  'threatStat = StatCard("THREAT", "HIGH", "Floor 2", "danger")',
  'fateStat = StatCard("JEV FATE", "74%", "Confident", "info")',
  'vitalsRow = Row([hpBar, mpBar, xpBar], 10)',
  'hpBar = ProgressBar("HP", 82, 100, 10, "success", true)',
  'mpBar = ProgressBar("MP", 45, 60, 6, "info", true)',
  'xpBar = ProgressBar("XP", 320, 500, 10, "accent", true)',
  'attrCard = Card([aTitle, radar], null)',
  'aTitle = TextContent("ATTRIBUTE SPREAD", "subtitle")',
  'radar = RadarChart(["STR", "DEX", "INT", "VIT", "LUK", "ARC"], [{label: "Hero", values: [8, 6, 9, 7, 5, 4]}], "STAT RADAR", 10)',
  'badgeRow = Row([b1, b2, b3], 8)',
  'b1 = Badge("BLEEDING", "danger")',
  'b2 = Badge("HASTED", "success")',
  'b3 = Badge("CURSED", "warning")',
].join('\n');

const BOSS_THREAT_MATRIX = [
  'root = Stack([tmHeader, tmCharts, tmCall, tmActions], 10)',
  'tmHeader = Card([riskGauge], thHdr)',
  'thHdr = CardHeader("BOSS THREAT MATRIX", "Live predictive model", "LIVE")',
  'riskGauge = Gauge("COUNTER RISK", 71, 0, 100, "%", "danger")',
  'tmCharts = Row([dpsCard, dmgCard], 10)',
  'dpsCard = Card([dpsTitle, dpsLine], null)',
  'dpsTitle = TextContent("DPS TRAJECTORY", "subtitle")',
  'dpsLine = LineChart(["T1", "T2", "T3", "T4", "T5"], [{label: "You", values: [120, 180, 240, 400, 620]}, {label: "Boss", values: [200, 220, 260, 300, 340]}], "BY TURN", 0, 700)',
  'dmgCard = Card([dmgTitle, dmgBar], null)',
  'dmgTitle = TextContent("DAMAGE BY TYPE", "subtitle")',
  'dmgBar = BarChart(["Fire", "Ice", "Void"], [{label: "Dealt", values: [620, 190, 75]}], "TOTALS", 700)',
  'tmCall = Callout("PATTERN DETECTED", "Boss enrages below 25% HP. Save your burst.", "warning")',
  'tmActions = Buttons([burstBtn, guardBtn, scanBtn], "row")',
  'burstBtn = Button("BURST", @GameAction("strike", "boss", "burst"), "danger")',
  'guardBtn = Button("BRACE", @GameAction("guard", "hero", "shield"), "secondary")',
  'scanBtn = Button("RESCAN", @GameAction("analyze", "boss", "scan"), "primary")',
].join('\n');

const ARCADE_SHOP_CONTROLS = [
  'root = Stack([shopCard, controlCard], 10)',
  'shopCard = Card([shopTabs], null)',
  'shopTabs = Tabs([{label: "Stock", content: stockPane}, {label: "Cart", content: cartPane}], 0)',
  'stockPane = Table(sCols, sRows, "Available Wares")',
  'sCols = [{key: "item", label: "Item"}, {key: "price", label: "Price", align: "right"}, {key: "tag", label: "Tag"}]',
  'sRows = [{item: "Health Potion", price: "30g", tag: "consumable"}, {item: "Iron Sword", price: "110g", tag: "weapon"}, {item: "Dragon Ward", price: "220g", tag: "ward"}]',
  'cartPane = ChoiceList("cart", [{label: "Health Potion x1", value: "hp-x1", hint: "30g"}, {label: "Iron Sword x1", value: "sword-x1", hint: "110g"}], @GameAction("cart", "select", "item"))',
  'controlCard = Card([cTitle, cSliders, cSwitches, cSelect, cInput, cActions], null)',
  'cTitle = TextContent("ARCADE CONTROLS", "subtitle")',
  'cSliders = Row([qtySlider], 8)',
  'qtySlider = Slider("qty", "Quantity", 1, 10, 1, 1)',
  'cSwitches = Row([autoToggle], 8)',
  'autoToggle = Toggle("auto-buy", "Auto-Buy", true)',
  'cSelect = Select("payment", "Payment", ["Gold", "Gems", "Credit"], 0)',
  'cInput = Input("note", "Order Note", "type...", "rush order")',
  'cActions = Buttons([payBtn, clearBtn], "row")',
  'payBtn = Button("PAY", @GameAction("buy", "cart", "checkout"), "primary")',
  'clearBtn = Button("CLEAR", @GameAction("clear", "cart", "reset"), "ghost")',
].join('\n');

export const PLAYGROUND_PRESETS: Array<{ id: string; name: string; description: string; openui: string }> = [
  {
    id: 'hero-telemetry-hud',
    name: 'Hero Telemetry HUD',
    description: 'StatCards, a RadarChart of attributes, vitals ProgressBars, and status Badges.',
    openui: HERO_TELEMETRY_HUD,
  },
  {
    id: 'boss-threat-matrix',
    name: 'Boss Threat Matrix',
    description: 'Counter-risk Gauge, DPS LineChart, damage BarChart, a warning Callout, and tactical Buttons.',
    openui: BOSS_THREAT_MATRIX,
  },
  {
    id: 'arcade-shop-controls',
    name: 'Arcade Shop & Controls',
    description: 'Shop Tabs with a stock Table and cart ChoiceList, plus Slider, Toggle, Select, and Input controls.',
    openui: ARCADE_SHOP_CONTROLS,
  },
];

const MERCHANT_FOLLOW_UP: Record<string, string> = {
  buy: 'merchant:buy',
  purchase: 'merchant:buy',
  haggle: 'merchant:haggle',
  offer: 'merchant:haggle',
  bid: 'merchant:haggle',
};

const DRAGON_FOLLOW_UP: Record<string, string> = {
  strike: 'dragon:strike',
  attack: 'dragon:strike',
  hit: 'dragon:strike',
  analyze: 'dragon:analyze',
  analyse: 'dragon:analyze',
  scan: 'dragon:analyze',
  inspect: 'dragon:analyze',
};

const ORACLE_FOLLOW_UP: Record<string, string> = {
  accept: 'oracle:accept',
  take: 'oracle:accept',
  pick: 'oracle:accept',
  divine: 'oracle:divine',
  scry: 'oracle:divine',
  pray: 'oracle:divine',
};

export function getReplayForAction(encounter: 'merchant' | 'dragon' | 'oracle', verb: string): ReplayScene {
  const normalized = verb.trim().toLowerCase();
  const fallback = `${encounter}:init`;
  const table =
    encounter === 'merchant' ? MERCHANT_FOLLOW_UP : encounter === 'dragon' ? DRAGON_FOLLOW_UP : ORACLE_FOLLOW_UP;
  const key = table[normalized] ?? fallback;
  return REPLAY_SCENES[key] ?? REPLAY_SCENES[fallback];
}

function esc(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

function buildActionButtons(actions: AvailableActionSpec[]): string[] {
  const names: string[] = [];
  const lines: string[] = [];
  actions.forEach((a, idx) => {
    const id = `actBtn${idx}`;
    names.push(id);
    lines.push(
      `${id} = Button("${esc(a.label)}", @GameAction("${esc(a.verb)}", "${esc(a.target)}", "${esc(a.payload)}"), "${a.variant}")`,
    );
  });
  return [`actionRow = Buttons([${names.join(', ')}], "row")`, ...lines];
}

export function buildDynamicScene(
  state: GameProgressState,
  encounter: 'merchant' | 'dragon' | 'oracle',
  feedback: string,
  jev: JevDecisionResult,
): ReplayScene {
  const actions = getAvailableActions(state, encounter);
  const btnLines = buildActionButtons(actions);
  const quest = getQuestObjective(state);

  if (encounter === 'oracle') {
    const blessingLabel =
      state.blessing === 'flame'
        ? 'Flame Sigil (+40% Fire)'
        : state.blessing === 'shadow'
          ? 'Shadow Coin (-25% Shop)'
          : state.blessing === 'aegis'
            ? 'Aegis Ward (+40 Max HP)'
            : 'None Yet';
    const openui = [
      'root = Stack([oracleCard, actionRow], 8)',
      'oracleCard = Card([statusRow, callout, questTable], hdr)',
      `hdr = CardHeader("GUILD ORACLE", "${esc(quest.shortLabel)}", "LV ${state.level}")`,
      'statusRow = Row([s1, s2], 8)',
      `s1 = StatCard("BLESSING", "${esc(blessingLabel)}", "${state.blessing === 'none' ? '+100g Reward' : 'Active'}", "${state.blessing === 'none' ? 'warning' : 'success'}")`,
      `s2 = StatCard("YOUR GOLD", "${state.gold}g", "Elixirs: ${state.inventory.elixirs}", "accent")`,
      `callout = Callout("${state.blessing === 'none' ? 'CHOOSE YOUR BLESSING' : 'PROPHECY REVEALED'}", "${esc(feedback)}", "${state.blessing === 'none' ? 'info' : 'success'}")`,
      'questTable = Table(cols, rows, "3-STEP DUNGEON QUEST")',
      'cols = [{key: "step", label: "Quest"}, {key: "goal", label: "Goal"}, {key: "status", label: "State"}]',
      `rows = [{step: "1. Oracle", goal: "Claim Blessing (+100g)", status: "${state.questStep > 1 ? 'DONE' : 'NOW'}"}, {step: "2. Shop", goal: "Buy Weapon or Shield", status: "${state.questStep > 2 ? 'DONE' : state.questStep === 2 ? 'NEXT' : 'LOCKED'}"}, {step: "3. Dragon", goal: "Slay Glitch Dragon", status: "${state.questStep === 4 ? 'CLEARED' : state.questStep === 3 ? 'READY' : 'LOCKED'}"}]`,
      ...btnLines,
    ].join('\n');

    return {
      id: `oracle:dynamic:${state.questStep}`,
      encounter: 'oracle',
      title: 'Guild Oracle',
      jev,
      openui,
    };
  }

  if (encounter === 'merchant') {
    const prices = getShopPrices(state);
    const mood = jev.answers.mood?.choice ?? 'guarded';
    const vaultText = state.secretVaultUnlocked
      ? `VAULT OPEN (${prices.discountPct}% OFF)`
      : prices.discountPct > 0
        ? `${prices.discountPct}% OFF`
        : 'Standard Prices';
    const rows = [
      `{item: "Firebrand Blade", perk: "Unlocks Fire Slash", cost: "${state.inventory.firebrandBlade ? 'OWNED' : `${prices.firebrand}g`}"}`,
      `{item: "Aegis Buckler", perk: "Unlocks Mirror Guard", cost: "${state.inventory.aegisBuckler ? 'OWNED' : `${prices.buckler}g`}"}`,
      `{item: "Elixir Flask", perk: "Heal +60 HP in fight", cost: "${prices.elixir}g"}`,
    ];
    if (state.secretVaultUnlocked) {
      rows.unshift(
        `{item: "Void Lance [VAULT]", perk: "1100 CRIT Skill!", cost: "${state.inventory.voidLance ? 'OWNED' : `${prices.voidLance}g`}"}`,
      );
    }

    const openui = [
      'root = Stack([shopCard, actionRow], 8)',
      'shopCard = Card([statusRow, callout, waresTable], hdr)',
      `hdr = CardHeader("GOBLIN SHOP", "Mood: ${esc(mood.toUpperCase())}", "${state.gold}g")`,
      'statusRow = Row([s1, s2], 8)',
      `s1 = StatCard("YOUR GOLD", "${state.gold}g", "Elixirs: ${state.inventory.elixirs}", "accent")`,
      `s2 = StatCard("DEAL TIER", "${esc(vaultText)}", "${state.secretVaultUnlocked ? 'Mythic Unlocked' : 'Try Haggle!'}", "${state.secretVaultUnlocked ? 'success' : 'info'}")`,
      `callout = Callout("GRIX THE MERCHANT", "${esc(feedback)}", "${state.secretVaultUnlocked ? 'success' : 'warning'}")`,
      'waresTable = Table(cols, rows, "GEAR & UNLOCKABLE SKILLS")',
      'cols = [{key: "item", label: "Item"}, {key: "perk", label: "Effect"}, {key: "cost", label: "Cost", align: "right"}]',
      `rows = [${rows.join(', ')}]`,
      ...btnLines,
    ].join('\n');

    return {
      id: `merchant:dynamic:${state.secretVaultUnlocked ? 'vault' : 'base'}`,
      encounter: 'merchant',
      title: 'Goblin Shop',
      jev,
      openui,
    };
  }

  // Dragon encounter
  if (state.dragon.defeated) {
    const openui = [
      'root = Stack([winCard, actionRow], 8)',
      'winCard = Card([winRow, winCall, gearTable], hdr)',
      `hdr = CardHeader("SILICON DUNGEON CLEARED!", "Glitch Dragon Defeated", "LV ${state.level}")`,
      'winRow = Row([w1, w2], 8)',
      `w1 = StatCard("HERO LEVEL", "LV ${state.level}", "+500 XP", "success")`,
      `w2 = StatCard("TREASURE", "${state.gold}g", "+300g Boss Loot", "accent")`,
      `winCall = Callout("★ CROWN OF SILICON UNLOCKED!", "${esc(feedback)}", "success")`,
      'gearTable = Table(cols, rows, "RUN SUMMARY")',
      'cols = [{key: "metric", label: "Stat"}, {key: "val", label: "Result", align: "right"}]',
      `rows = [{metric: "Turns Taken", val: "${state.stats.turnsTaken}"}, {metric: "Jev AI Decisions", val: "${state.stats.jevDecisions}"}, {metric: "Gold Spent", val: "${state.stats.goldSpent}g"}]`,
      ...btnLines,
    ].join('\n');

    return {
      id: 'dragon:victory',
      encounter: 'dragon',
      title: 'Victory!',
      jev,
      openui,
    };
  }

  const intent = state.dragon.nextIntent.toUpperCase();
  const hasTelemetry = state.turnLog.length >= 2;
  const chartBlock = hasTelemetry
    ? [
        'chartCard = Card([dpsChart], hdr2)',
        'hdr2 = CardHeader("COMBAT LOG", "Damage Dealt vs Taken", "LIVE")',
        `dpsChart = LineChart([${state.turnLog.map((t) => `"${esc(t.turn)}"`).join(', ')}], [{label: "Dealt", values: [${state.turnLog.map((t) => t.dealt).join(', ')}]}, {label: "Taken", values: [${state.turnLog.map((t) => t.taken).join(', ')}]}], "BY TURN", 0)`,
      ]
    : [
        'chartCard = Card([intentGauge], hdr2)',
        'hdr2 = CardHeader("DRAGON INTENT", "Predicted Next Move", "THREAT")',
        `intentGauge = Gauge("${esc(intent)} DANGER", ${intent === 'ENRAGE' ? 85 : intent === 'BREATH' ? 65 : 40}, 0, 100, "%", "${intent === 'ENRAGE' ? 'danger' : 'warning'}")`,
      ];

  const openui = [
    `root = Stack([bossCard, chartCard, actionRow], 8)`,
    'bossCard = Card([bossHpBar, shieldBar, heroHpBar, combatCall], hdr)',
    `hdr = CardHeader("GLITCH DRAGON", "Next Move: ${esc(intent)}", "BOSS")`,
    `bossHpBar = ProgressBar("BOSS HP", ${state.dragon.hp}, ${state.dragon.maxHp}, 10, "danger", true)`,
    `shieldBar = ProgressBar("SHIELD", ${state.dragon.shield}, ${state.dragon.maxShield}, 8, "info", true)`,
    `heroHpBar = ProgressBar("HERO HP", ${state.hp}, ${state.maxHp}, 10, "success", true)`,
    `combatCall = Callout("${state.stats.turnsTaken === 0 ? 'PREPARE FOR BATTLE' : 'TURN RESOLVED'}", "${esc(feedback)}", "${state.dragon.shield > 0 ? 'warning' : 'success'}")`,
    ...chartBlock,
    ...btnLines,
  ].join('\n');

  return {
    id: `dragon:turn:${state.stats.turnsTaken}`,
    encounter: 'dragon',
    title: 'Glitch Dragon',
    jev,
    openui,
  };
}
