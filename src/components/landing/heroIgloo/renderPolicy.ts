/** Keep both retina and very large displays within a bounded fragment budget. */
export function heroPixelRatio(width: number, height: number, deviceRatio: number, quality: number) {
  return Math.min(deviceRatio || 1, 1 + 0.65 * quality,
    Math.sqrt((780_000 + 1_320_000 * quality) / Math.max(1, width * height)));
}

/** Stop requesting frames entirely once the camera reaches its scroll target. */
export function advanceHeroCamera(current: number, target: number, elapsedMs: number) {
  const next = current + (target - current) * (1 - Math.exp(-Math.min(elapsedMs, 50) / 125));
  return Math.abs(target - next) < 0.001 ? target : next;
}
