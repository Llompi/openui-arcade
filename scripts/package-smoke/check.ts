import { OpenUICanvasRenderer, type CanvasRendererOptions } from 'openui-arcade';

const options: CanvasRendererOptions = { theme: 'rpg16', onAction: (event) => console.log('action', event.type) };
const renderer = new OpenUICanvasRenderer(options);
const result = renderer.setSource('root = Stack([hdr, hp], 8)\nhdr = CardHeader("VOLT SENTINEL", "Turn 2", "F1/5")\nhp = ProgressBar("ENEMY HP", 21, 35, 10, "danger", true)\n');
if (!result || result.meta.errors.length > 0) throw new Error('parse failed: ' + JSON.stringify(result?.meta.errors));

const drawn: string[] = [];
const ctx = new Proxy({}, {
  get(_target, key) {
    if (key === 'fillText') return (text: string) => drawn.push(text);
    if (key === 'measureText') return (text: string) => ({ width: text.length * 6 });
    if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
    if (key === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
    return () => undefined;
  },
  set() { return true; },
}) as unknown as CanvasRenderingContext2D;
renderer.render(ctx, { x: 0, y: 0, w: 390, h: 844 }, 0);
if (!drawn.some((text) => text.includes('VOLT SENTINEL'))) throw new Error('header not drawn: ' + drawn.join('|'));

// The standard dialect: a program written for @openuidev/react-ui draws unchanged.
const standard = new OpenUICanvasRenderer({ dialect: 'standard' });
standard.setSource('root = Card([CardHeader("Party"), PieChart(["Fire", "Ice"], [3, 2], "donut")])', true);
drawn.length = 0;
standard.render(ctx, { x: 0, y: 0, w: 390, h: 844 }, 0);
if (!drawn.includes('Party') || drawn.some((text) => text.startsWith('['))) throw new Error('standard program not drawn: ' + drawn.join('|'));
console.log('OK, drew', drawn.length, 'text runs');
