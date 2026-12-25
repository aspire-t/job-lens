export function jitteredDelay(baseMs: number, random: () => number = Math.random): number {
  return Math.round(baseMs * (0.85 + random() * 0.4))
}

export type ScrollStep = { delta: number; pauseMs: number }

export function planHumanScroll(random: () => number = Math.random): ScrollStep[] {
  const count = 3 + Math.floor(random() * 4)
  const steps: ScrollStep[] = []
  for (let index = 0; index < count; index += 1) {
    const back = random() > 0.85
    const delta = back
      ? -Math.round(50 + random() * 100)
      : Math.round(150 + random() * 350)
    const pauseMs = random() < 0.3
      ? Math.round(2000 + random() * 2000)
      : Math.round(500 + random() * 1000)
    steps.push({ delta, pauseMs })
  }
  return steps
}

export function humanPageDelayMs(baseMs: number, random: () => number = Math.random): number {
  const low = Math.max(8000, baseMs)
  const high = Math.max(low + 4000, Math.round(baseMs * 2.5))
  return Math.round(low + random() * (high - low))
}

export function humanDetailDelayMs(baseMs: number, random: () => number = Math.random): number {
  const low = Math.max(10000, baseMs)
  const high = Math.max(low + 6000, Math.round(baseMs * 3))
  return Math.round(low + random() * (high - low))
}

export function buildScrollByJs(delta: number): string {
  return `(() => {
  const els = Array.from(document.querySelectorAll('*'))
    .filter(e => e.scrollHeight > e.clientHeight + 100 && e.clientHeight > 400);
  const scroller = els.sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
  if (scroller) {
    scroller.scrollBy(0, ${Math.round(delta)});
    scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
  } else {
    window.scrollBy(0, ${Math.round(delta)});
  }
  return JSON.stringify({ scrolled: true });
})()`
}
