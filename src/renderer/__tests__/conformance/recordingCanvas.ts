/** A 2D context that records text and accepts every other call, for drawing in Node. */
export function createRecordingCanvas(): { ctx: CanvasRenderingContext2D; texts: string[] } {
  const texts: string[] = [];
  const noop = () => {};
  const ctx = new Proxy(
    {
      fillStyle: '',
      strokeStyle: '',
      font: '',
      fillText: (text: string) => texts.push(text),
      measureText: (text: string) => ({ width: text.length * 6 }),
      createRadialGradient: () => ({ addColorStop: noop }),
      createLinearGradient: () => ({ addColorStop: noop }),
    } as Record<string | symbol, unknown>,
    {
      get: (target, key) => (key in target ? target[key] : noop),
      set: (target, key, value) => {
        target[key] = value;
        return true;
      },
    },
  ) as unknown as CanvasRenderingContext2D;
  return { ctx, texts };
}
