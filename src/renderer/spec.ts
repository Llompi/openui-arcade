import { z } from 'zod/v4';
import {
  action,
  createLibrary,
  defineAction,
  defineComponent,
  generateSystemPrompt,
} from '@openuidev/lang-core';

const ToneEnum = z.enum(['accent', 'success', 'warning', 'danger', 'info']);

const SeriesSchema = z.object({
  label: z.string(),
  values: z.array(z.number()),
  color: z.string().optional(),
});

const TabItemSchema = z.object({
  label: z.string(),
  content: z.any(),
});

const AccordionItemSchema = z.object({
  title: z.string(),
  content: z.any(),
  defaultOpen: z.boolean().optional(),
});

const TableColumnSchema = z.object({
  key: z.string(),
  label: z.string(),
  align: z.enum(['left', 'right']).optional(),
});

const ChoiceOptionSchema = z.object({
  label: z.string(),
  value: z.string(),
  hint: z.string().optional(),
});

const TarotCardSchema = z.object({
  id: z.string(),
  numeral: z.string(),
  name: z.string(),
  subtitle: z.string().optional(),
  effect: z.string(),
  curse: z.string().optional(),
  tone: ToneEnum.optional(),
  reversed: z.boolean().optional(),
  action: action().optional(),
});

const DiceItemSchema = z.object({
  sides: z.number(),
  value: z.number(),
  locked: z.boolean().optional(),
  cursed: z.boolean().optional(),
  used: z.boolean().optional(),
});

const SlotItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  rule: z.string(),
  formula: z.string(),
  pill: z.string().optional(),
  used: z.boolean().optional(),
  locked: z.boolean().optional(),
  highlighted: z.boolean().optional(),
  tone: ToneEnum.optional(),
  action: action().optional(),
});

const CoinItemSchema = z.object({
  face: z.enum(['heads', 'tails', 'edge']),
  label: z.string().optional(),
});

export const GameAction = defineAction({
  name: 'GameAction',
  description: 'Trigger an in-game RPG action such as attack, negotiate, buy, accept, or flee',
  params: z.object({
    verb: z.string(),
    target: z.string().optional(),
    payload: z.string().optional(),
  }),
});

// Forward-friendly child union for layout containers:
// Note: createLibrary resolves components inside the library; using z.any() for recursive children
// keeps Zod schema compilation fast while individual components stay strictly typed.
const AnyChild = z.any();

export const CardHeader = defineComponent({
  name: 'CardHeader',
  description: 'Header bar for an RPG card with title, optional subtitle, and optional badge text',
  props: z.object({
    title: z.string(),
    subtitle: z.string().optional(),
    badge: z.string().optional(),
  }),
  component: 'CardHeader',
});

export const TextContent = defineComponent({
  name: 'TextContent',
  description: 'Render crisp pixel-art text in regular, heading, or muted style',
  props: z.object({
    text: z.string(),
    variant: z.enum(['body', 'title', 'subtitle', 'muted', 'code']).optional(),
  }),
  component: 'TextContent',
});

export const Badge = defineComponent({
  name: 'Badge',
  description: 'Compact colored RPG pill badge',
  props: z.object({
    label: z.string(),
    tone: ToneEnum.optional(),
  }),
  component: 'Badge',
});

export const Tag = defineComponent({
  name: 'Tag',
  description: 'Compact bracketed pixel tag',
  props: z.object({
    label: z.string(),
    tone: ToneEnum.optional(),
  }),
  component: 'Tag',
});

export const Divider = defineComponent({
  name: 'Divider',
  description: 'Horizontal pixel divider rule with optional centered label',
  props: z.object({
    label: z.string().optional(),
  }),
  component: 'Divider',
});

export const Callout = defineComponent({
  name: 'Callout',
  description: 'Highlighted RPG alert box for boss warnings, oracle prophecies, or shop deals',
  props: z.object({
    title: z.string(),
    message: z.string(),
    tone: ToneEnum.optional(),
  }),
  component: 'Callout',
});

export const StatCard = defineComponent({
  name: 'StatCard',
  description: 'Compact metric tile showing a stat label, value, and optional delta',
  props: z.object({
    label: z.string(),
    value: z.string(),
    delta: z.string().optional(),
    tone: ToneEnum.optional(),
  }),
  component: 'StatCard',
});

export const ProgressBar = defineComponent({
  name: 'ProgressBar',
  description: 'Segmented pixel-art HP, MP, XP, or charge bar',
  props: z.object({
    label: z.string().optional(),
    value: z.number(),
    max: z.number().optional(),
    segments: z.number().optional(),
    tone: ToneEnum.optional(),
    showValue: z.boolean().optional(),
  }),
  component: 'ProgressBar',
});

export const Gauge = defineComponent({
  name: 'Gauge',
  description: 'Radial pixel-art probability or threat gauge (0-100)',
  props: z.object({
    label: z.string(),
    value: z.number(),
    min: z.number().optional(),
    max: z.number().optional(),
    unit: z.string().optional(),
    tone: ToneEnum.optional(),
  }),
  component: 'Gauge',
});

export const Table = defineComponent({
  name: 'Table',
  description: 'Retro pixel-bordered RPG inventory, loot, or quest table',
  props: z.object({
    columns: z.array(TableColumnSchema),
    rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]))),
    caption: z.string().optional(),
  }),
  component: 'Table',
});

export const BarChart = defineComponent({
  name: 'BarChart',
  description: 'Canvas 2D pixel bar chart for damage logs, prices, or confidence distributions',
  props: z.object({
    labels: z.array(z.string()),
    series: z.array(SeriesSchema),
    title: z.string().optional(),
    maxValue: z.number().optional(),
  }),
  component: 'BarChart',
});

export const LineChart = defineComponent({
  name: 'LineChart',
  description: 'Canvas 2D pixel line chart for combat telemetry or DPS over turns',
  props: z.object({
    labels: z.array(z.string()),
    series: z.array(SeriesSchema),
    title: z.string().optional(),
    minValue: z.number().optional(),
    maxValue: z.number().optional(),
  }),
  component: 'LineChart',
});

export const RadarChart = defineComponent({
  name: 'RadarChart',
  description: 'Canvas 2D RPG character/boss attribute spider chart',
  props: z.object({
    axes: z.array(z.string()),
    series: z.array(SeriesSchema),
    title: z.string().optional(),
    maxValue: z.number().optional(),
  }),
  component: 'RadarChart',
});

export const Button = defineComponent({
  name: 'Button',
  description: 'Interactive pixel RPG action button',
  props: z.object({
    label: z.string(),
    action: action().optional(),
    variant: z.enum(['primary', 'secondary', 'danger', 'ghost']).optional(),
  }),
  component: 'Button',
});

export const Buttons = defineComponent({
  name: 'Buttons',
  description: 'Horizontal or wrapped group of action buttons',
  props: z.object({
    buttons: z.array(Button.ref),
    layout: z.enum(['row', 'column']).optional(),
  }),
  component: 'Buttons',
});

export const Slider = defineComponent({
  name: 'Slider',
  description: 'Interactive pixel slider for haggling bids, power allocation, or wager gold',
  props: z.object({
    name: z.string(),
    label: z.string(),
    min: z.number(),
    max: z.number(),
    step: z.number().optional(),
    defaultValue: z.number().optional(),
  }),
  component: 'Slider',
});

export const Toggle = defineComponent({
  name: 'Toggle',
  description: 'Interactive pixel ON/OFF switch',
  props: z.object({
    name: z.string(),
    label: z.string(),
    defaultChecked: z.boolean().optional(),
  }),
  component: 'Toggle',
});

export const Select = defineComponent({
  name: 'Select',
  description: 'Interactive pixel option cycler',
  props: z.object({
    name: z.string(),
    label: z.string(),
    options: z.array(z.string()),
    defaultIndex: z.number().optional(),
  }),
  component: 'Select',
});

export const Input = defineComponent({
  name: 'Input',
  description: 'Interactive canvas text input box (no DOM input)',
  props: z.object({
    name: z.string(),
    label: z.string().optional(),
    placeholder: z.string().optional(),
    defaultValue: z.string().optional(),
  }),
  component: 'Input',
});

export const ChoiceList = defineComponent({
  name: 'ChoiceList',
  description: 'Selectable RPG dialogue/quest choice menu with optional action trigger',
  props: z.object({
    name: z.string(),
    options: z.array(ChoiceOptionSchema),
    action: action().optional(),
  }),
  component: 'ChoiceList',
});

export const Card = defineComponent({
  name: 'Card',
  description: '9-slice pixel-art bordered RPG panel container',
  props: z.object({
    children: z.array(AnyChild),
    header: z.optional(CardHeader.ref),
  }),
  component: 'Card',
});

export const Stack = defineComponent({
  name: 'Stack',
  description: 'Vertical stack layout container',
  props: z.object({
    children: z.array(AnyChild),
    gap: z.number().optional(),
  }),
  component: 'Stack',
});

export const Row = defineComponent({
  name: 'Row',
  description: 'Horizontal row layout container',
  props: z.object({
    children: z.array(AnyChild),
    gap: z.number().optional(),
  }),
  component: 'Row',
});

export const Tabs = defineComponent({
  name: 'Tabs',
  description: 'Interactive pixel tab switcher',
  props: z.object({
    items: z.array(TabItemSchema),
    defaultTab: z.number().optional(),
  }),
  component: 'Tabs',
});

export const Accordion = defineComponent({
  name: 'Accordion',
  description: 'Collapsible pixel lore/stats accordion',
  props: z.object({
    items: z.array(AccordionItemSchema),
  }),
  component: 'Accordion',
});

export const TarotHand = defineComponent({
  name: 'TarotHand',
  description: 'Hand of interactive pixel-art Arcana cards (upright or reversed) that trigger GameActions on tap',
  props: z.object({
    cards: z.array(TarotCardSchema),
    title: z.string().optional(),
    selectedId: z.string().optional(),
  }),
  component: 'TarotHand',
});

export const DiceTray = defineComponent({
  name: 'DiceTray',
  description: 'Interactive pixel dice tray with variable dice counts/sides (d6/d8/d10/d20), tap-to-select/lock, and roll trigger',
  props: z.object({
    dice: z.array(DiceItemSchema),
    target: z.number().optional(),
    label: z.string().optional(),
    rollAction: action().optional(),
    hint: z.string().optional(),
    selectedIndex: z.number().optional(),
  }),
  component: 'DiceTray',
});

export const SlotBoard = defineComponent({
  name: 'SlotBoard',
  description: '2x2 interactive tactical equipment/spell slot board where rolled dice are socketed into constrained rules',
  props: z.object({
    slots: z.array(SlotItemSchema),
    title: z.string().optional(),
    selectedDieLabel: z.string().optional(),
  }),
  component: 'SlotBoard',
});

export const ChamberRack = defineComponent({
  name: 'ChamberRack',
  description: 'Visual pixel chamber rack showing remaining Live crimson vs Blank gold shells, optional peek state, and threat damage',
  props: z.object({
    liveCount: z.number(),
    blankCount: z.number(),
    nextPeek: z.enum(['live', 'blank']).nullable().optional(),
    threatDmg: z.number().optional(),
    title: z.string().optional(),
    subtitle: z.string().optional(),
  }),
  component: 'ChamberRack',
});

export const CoinFlip = defineComponent({
  name: 'CoinFlip',
  description: 'Interactive multi-coin flip wager widget supporting heads, tails, rare edge glitches, and streaks',
  props: z.object({
    coins: z.array(CoinItemSchema),
    label: z.string().optional(),
    headsReward: z.string().optional(),
    tailsRisk: z.string().optional(),
    streak: z.number().optional(),
    flipAction: action().optional(),
  }),
  component: 'CoinFlip',
});

export const SkullTrack = defineComponent({
  name: 'SkullTrack',
  description: 'Mini Skull Checkpoint escalation bar showing rule twists, Push Deeper vs Cash Out stakes',
  props: z.object({
    skulls: z.number(),
    maxSkulls: z.number(),
    checkpointTitle: z.string().optional(),
    ruleTwist: z.string().optional(),
    pushAction: action().optional(),
    cashoutAction: action().optional(),
  }),
  component: 'SkullTrack',
});

export const arcadeLibrary = createLibrary({
  root: 'Stack',
  id: 'openui-arcade',
  components: [
    Stack,
    Row,
    Card,
    CardHeader,
    Tabs,
    Accordion,
    Divider,
    TextContent,
    Badge,
    Tag,
    Callout,
    StatCard,
    ProgressBar,
    Gauge,
    Table,
    BarChart,
    LineChart,
    RadarChart,
    Button,
    Buttons,
    Slider,
    Toggle,
    Select,
    Input,
    ChoiceList,
    TarotHand,
    DiceTray,
    CoinFlip,
    SkullTrack,
    SlotBoard,
    ChamberRack,
  ],
  actions: [GameAction],
  componentGroups: [
    {
      name: 'Layout',
      components: ['Stack', 'Row', 'Card', 'CardHeader', 'Tabs', 'Accordion', 'Divider'],
    },
    {
      name: 'Display & RPG Telemetry',
      components: ['TextContent', 'Badge', 'Tag', 'Callout', 'StatCard', 'ProgressBar', 'Gauge'],
    },
    {
      name: 'Fate & Chance Mechanics',
      components: ['TarotHand', 'DiceTray', 'CoinFlip', 'SkullTrack', 'SlotBoard', 'ChamberRack'],
    },
    {
      name: 'Data Visualization',
      components: ['Table', 'BarChart', 'LineChart', 'RadarChart'],
    },
    {
      name: 'Interactive Controls',
      components: ['Button', 'Buttons', 'Slider', 'Toggle', 'Select', 'Input', 'ChoiceList'],
    },
  ],
});

export const arcadeJSONSchema = arcadeLibrary.toJSONSchema();

export function generateArcadeSystemPrompt(): string {
  const baseSpec = arcadeLibrary.toSpec();
  return generateSystemPrompt({
    library: {
      ...baseSpec,
      schema: arcadeJSONSchema,
    },
    promptOptions: {
      toolCalls: false,
      bindings: false,
      builtinFunctions: false,
      preamble: [
        'You are the diegetic RPG interface designer for SILICON DUNGEON, an HTML5 Canvas pixel-art game.',
        'Respond ONLY in valid OpenUI Lang statements (no markdown fences, no prose outside OpenUI Lang).',
        'Every statement has the form `id = ComponentName(arg1, arg2, ...)` using positional arguments in the exact signature order.',
        'Always define `root = Stack([...])`. Never pass a CardHeader inside BOTH Card children AND Card header prop (pass it only as the 2nd header argument).',
        'CRITICAL UX RULES:',
        '1. Write fun, clear IN-WORLD RPG UI that tells the player what just happened and what to do next. NEVER output raw AI/telemetry jargon like "Jev System-1 Telemetry", "Decision Confidence", "Probabilities", or "Distribution 0 1 2 3" — keep the UI pure game world!',
        '2. Keep screens compact (1-2 Cards max, 1 concise Callout, at most 1 Gauge or 1 Chart) and ALWAYS include the tactile fate widgets (`TarotHand`, `DiceTray`, `CoinFlip`, `SkullTrack`) provided in Encounter State rather than generic text buttons alone.',
        '3. Stay strictly scoped to the current encounter and NEVER emit `Input` components or ask the user to type freeform text.',
        '4. For Buttons and interactive Fate widgets (`TarotHand`, `DiceTray`, `CoinFlip`, `SkullTrack`), use ONLY exact verb/target/payload pairs from `availableActions` or the exact fate snapshot in Encounter State.',
      ].join('\n'),
      examples: [
        [
          'root = Stack([shopCard, actionRow], 8)',
          'shopCard = Card([statusRow, msg, wares], hdr)',
          'hdr = CardHeader("GOBLIN SHOP", "Grix Black-Market", "145g")',
          'statusRow = Row([goldStat, discStat], 8)',
          'goldStat = StatCard("YOUR GOLD", "145g", "Ready", "accent")',
          'discStat = StatCard("DISCOUNT", "25% OFF", "Vault Open", "success")',
          'msg = Callout("GRIX GRINS", "Buy Firebrand Blade to unlock Fire Slash for the Dragon!", "info")',
          'wares = Table(cols, rows, "GEAR & POTIONS")',
          'cols = [{key: "item", label: "Item"}, {key: "perk", label: "Unlocks"}, {key: "cost", label: "Cost", align: "right"}]',
          'rows = [{item: "Firebrand Blade", perk: "Fire Slash (650+)", cost: "90g"}, {item: "Aegis Buckler", perk: "Mirror Guard", cost: "70g"}]',
          'actionRow = Buttons([b1, b2, b3], "row")',
          'b1 = Button("FIREBRAND (90g)", @GameAction("buy", "firebrand", "90"), "primary")',
          'b2 = Button("HAGGLE VAULT", @GameAction("haggle", "merchant", "vault"), "secondary")',
          'b3 = Button("BACK TO DUNGEON", @GameAction("leave", "merchant", "none"), "ghost")',
        ].join('\n'),
      ],
    },
  });
}
