/** Lightweight WebGL capability probe (SSR-safe, no Three.js import). */
export function hasWebGL(): boolean {
  if (typeof window === "undefined") return false;
  let canvas: HTMLCanvasElement | null = null;
  let context: WebGLRenderingContext | WebGL2RenderingContext | null = null;
  try {
    canvas = document.createElement("canvas");
    context =
      canvas.getContext("webgl2") ??
      canvas.getContext("webgl") ??
      (canvas.getContext("experimental-webgl") as WebGLRenderingContext | null);
    return context !== null;
  } catch {
    return false;
  } finally {
    // A probe must not consume one of the browser's scarce WebGL contexts.
    // Release it immediately; R3F creates the single real context after idle.
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}
