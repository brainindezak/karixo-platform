// ─── HERO IMAGE-FIT MATH (pure, dependency-free) ────────────────────────────
// Pure mirrors of CSS `object-fit`, extracted so they can be unit-tested and
// reused independently of any specific hero implementation. These are the exact
// helpers the legacy canvas hero used at draw time; they remain covered by
// src/tests/ui-regressions.test.ts and are kept as a stable, documented API.

export interface ImageFitMetrics {
  drawWidth: number;
  drawHeight: number;
  offsetX: number;
  offsetY: number;
}

/** object-fit: contain — entire image visible, letterboxed, centered. */
export function computeContainFit(
  imgW: number,
  imgH: number,
  viewW: number,
  viewH: number
): ImageFitMetrics {
  if (!imgW || !imgH || !viewW || !viewH) {
    return { drawWidth: 0, drawHeight: 0, offsetX: 0, offsetY: 0 };
  }

  const imgRatio = imgW / imgH;
  const viewRatio = viewW / viewH;

  if (viewRatio > imgRatio) {
    const drawH = viewH;
    const drawW = viewH * imgRatio;
    return {
      drawWidth: drawW,
      drawHeight: drawH,
      offsetX: (viewW - drawW) / 2,
      offsetY: 0,
    };
  }

  const drawW = viewW;
  const drawH = viewW / imgRatio;
  return {
    drawWidth: drawW,
    drawHeight: drawH,
    offsetX: 0,
    offsetY: (viewH - drawH) / 2,
  };
}

/** object-fit: cover — fills the view, cropping the overflowing axis. */
export function computeCoverFit(
  imgW: number,
  imgH: number,
  viewW: number,
  viewH: number
): ImageFitMetrics {
  if (!imgW || !imgH || !viewW || !viewH) {
    return { drawWidth: 0, drawHeight: 0, offsetX: 0, offsetY: 0 };
  }

  const imgRatio = imgW / imgH;
  const viewRatio = viewW / viewH;

  if (viewRatio > imgRatio) {
    const drawW = viewW;
    const drawH = viewW / imgRatio;
    return {
      drawWidth: drawW,
      drawHeight: drawH,
      offsetX: 0,
      offsetY: (viewH - drawH) / 2,
    };
  }

  const drawH = viewH;
  const drawW = viewH * imgRatio;
  return {
    drawWidth: drawW,
    drawHeight: drawH,
    offsetX: (viewW - drawW) / 2,
    offsetY: 0,
  };
}
