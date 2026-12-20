# Design System — "Atril" (IPC Setlists)

## Visual Direction
Warm tactile mobile-native utility ("El atril del músico"). Built for one-handed phone operation and dim stage legibility, anchored in the golden-amber and deep espresso ink of the Iglesia Puerta del Cielo emblem.

## Four World Contributions (Operate Mode)
1. **Typography**:
   - Display / Screen Titles: `Literata` (optical serif echoing the IPC emblem, tight tracking `-0.02em`, `text-wrap: balance`).
   - UI & Reading Body: `Atkinson Hyperlegible Next` (engineered for high legibility at arm's length on a music stand).
   - Chords, Keys, Tempo & Counts: `JetBrains Mono` with `font-variant-numeric: tabular-nums`.
2. **Palette (OKLCH, Warm Tinted Neutrals)**:
   - Light ground: warm paper `oklch(0.975 0.012 78)` (`#faf6f0`); elevated surface `#ffffff`; sunken tint `#f2ebe1`.
   - Dark ground (stage-ready): warm espresso ink `oklch(0.18 0.012 60)` (`#13110f`); elevated surface `#1d1916`; sunken surface `#27221d`.
   - Primary accent: IPC amber `oklch(0.72 0.165 62)` (`#d96b07` light / `#f5a524` dark), reserved strictly for the single primary thumb CTA and active navigation state.
   - Musical notation semantics: Chords in warm amber (`#b84700` / `#ffbe55`); **slash-chord bass notes (`/C#`, `/F#`) in emerald green (`#15803d` / `#4ade80`)** on a soft emerald tint.
3. **Density & Hierarchy**:
   - Single-surface grouped lists (`.list-group`) with hairline dividers (`1px solid var(--border)`), 52–60px touch rows.
   - **Zero nested cards**, **zero one-sided border bars**, **zero eyebrow kickers above headings**, **zero emoji icons** in chrome.
   - Progressive disclosure via native `<dialog>` **Bottom Sheets** sliding up from thumb zone on phones.
4. **Signature Move**:
   - **La Espina del Setlist + Dock de Atril**: On `Hoy`, the service songs are linked along a vertical numbered play-order spine (`1 → 2 → 3 → 4`) leading from one full-width thumb CTA ("Abrir Atril en Escenario"). Inside the Atril, lyrics fill the screen while transposition, capo, BPM pulse, and prev/next song live in a docked bottom thumb bar.
