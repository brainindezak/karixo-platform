// Tiny DOM-to-WebGL bridge. Keep this module free of Three.js so importing the
// server-rendered hero does not pull the 3D engine into the initial JS graph.
export const scrollBus = { current: 0 };
export const progressBus = { current: 0 };
export const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);
