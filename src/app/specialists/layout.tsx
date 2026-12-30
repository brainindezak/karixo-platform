import type { ReactNode } from "react";

// No role guard and no robots metadata at this level — deliberately.
// The /specialists directory page guards itself (authenticated client +
// noindex, see page.tsx) and the compare tool keeps its own guard/noindex
// layout. Individual public profiles under [id] are server-rendered public
// pages whose indexability is decided per-profile by the shared quality
// gate (see [id]/page.tsx). A subtree-wide guard here would redirect every
// crawler (and guest) away from those public profiles before any HTML
// exists.
export default function SpecialistsLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
