// Next.js's Node server exposes AsyncLocalStorage globally before loading its
// server runtime. Plain Node test processes don't do that automatically, but
// route-level integration tests that use unstable_cache need the same runtime.
import { AsyncLocalStorage } from "node:async_hooks";

globalThis.AsyncLocalStorage ??= AsyncLocalStorage;
