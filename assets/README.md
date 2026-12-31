# Darbar (दरबार) — Physical Kit Visual Bill of Materials

> **Note:** These 8 studio product mockups (`1200×800` PNG) were rendered from Darbar's real card portraits, House Colors ([`public/js/cardRenderer.js`](../public/js/cardRenderer.js#L25-L32)), and palette as concept mockups for a physical board game edition. Test-scan the QR card and complete CMYK / 300 DPI / `3 mm` bleed prepress checks before factory printing. See also the [Royal Packaging & Box Design](./BOX_DESIGN.md).

| Visualization | Component | Exact Qty | Why Darbar Specifically Needs It |
| --- | --- | --- | --- |
| ![Role (Influence) Cards](./kit_01_role_cards.png) | **Role (Influence) Cards** | **21** (+3 spare/bonus to fill a press sheet) | 4× each core role (`Yuvaraj`, `Senapati`, `Jasoos`, `Mantri`, `Tahsildar`) + 1× `Vetal` (4–6P only). Use 310–330 gsm black-core linen stock so no light leaks through cards in bright rooms. |
| ![Double-Sided Reference Mats](./kit_02_reference_mats.png) | **Double-Sided Reference Mats** | **6** (1 per House Color) | `Ruby`, `Peacock`, `Saffron`, `Amethyst`, `Jade`, `Coral` (matching [`cardRenderer.js`](../public/js/cardRenderer.js#L25-L32)). Darbar has 11 actions (more than Coup's 7), so players need a clean visual chart of costs, blocks, `Loot` pairs, `MaarKaat` (5c), and `Balidhaan` (10c) right in front of them. |
| ![Khazana Coins (Mohurs)](./kit_03_mohur_coins.png) | **Khazana Coins (Mohurs)** | **70–75 total value** *(do not copy Coup's 50)* | 6P simulations via [`scripts/analyze_mechanics.ts`](../scripts/analyze_mechanics.ts) drained a 60-coin digital treasury down to 6 coins left. A smart, cost-effective mix is `55 × 1-Mohur` + `4 × 5-Mohur` (75 total value) — or `72` single-denomination coins if you want simpler tactile stacking. |
| ![Khazana Centerpiece and Velvet Potli Pouch](./kit_04_khazana_potli.png) | **Khazana Centerpiece / Pouch** | **1** | A cloth silk/velvet *potli* drawstring pouch (doubles as coin storage in the box) plus an optional folded rigid tray / felt well so `MaarKaat`/`Hathya`/`Balidhaan` spends are unmistakable. |
| ![Escrow Ring / Resolution Mat](./kit_05_escrow_ring.png) | **Escrow Ring / Resolution Mat** | **1** | Small coaster-sized card or felt ring where `5c` `MaarKaat`, `10c` `Balidhaan`, and `5c` escape payments sit in escrow until the challenge ladder finishes. Prevents table arguments over who paid what. |
| ![Wearable House Signet Rings and Samrat Ring](./kit_06_crest_tokens.png) | **Wearable House Signet Rings** | **6 + 1 Samrat Ring** | Players **wear** their adjustable antique-brass, hard-enamel House Signet Ring (`Ruby ❖`–`Coral ❋`) so every raised hand calling *Chunauti!* or blocking is instantly unmistakable—plus 1 ruby-cabochon **Samrat Lotus-Crown Ring** worn by the starting player / reigning winner. |
| ![Pocket Rulebook Booklet](./kit_07_rulebook.png) | **Rulebook Booklet** | **1** (`12–16 pp`) | Pocket-sized saddle-stitched booklet with visual flowcharts for `Loot` pairs, `MaarKaat` purge ladder, and `Balidhaan` 5c escape—plus a 1-page "First Turn Quick-Start." |
| ![Companion App QR Card](./kit_08_qr_card.png) | **Companion App QR Card** | **1** | Links straight to https://darbar-court.onrender.com/ for solo practice vs AI bots, built-in challenge countdown timer, voice narration, and scheduled rooms. Huge retention flywheel. |

---

## Pre-Press Notes Before Prototyping

- **Card sizing:** Decide between **Poker (`63.5 × 88 mm`)** for lowest box/freight cost vs. **Tarot (`70 × 120 mm`)** to showcase the full miniature portrait detail.
- **Spare press-sheet slots (cards 22–24):** Decide what fills them (e.g., optional **2nd `Vetal`** for a wilder 6P variant, **Samrat title card**, or **companion QR card**).
- **Coin material:** Punchboard cardboard (`Standard Edition`) vs. antique-brass stamped metal Mohurs (`Collector's Edition`).
- **Ring sizing & safety:** Use **open-back adjustable bands** (fits US ~5–12 with one mold / zero sizing SKUs) in antique-brass plated zinc alloy with **lead- and nickel-free plating** (`CPSIA` / `EN71` / `REACH` compliance for wearable game jewelry).
- **Rulebook lock:** Finalize the 4 edge-case rulings (`Balidhaan` Step 1 vs. Step 2 escrow/refund timing, `MaarKaat` 1st-miss penalty, early termination when the initiator is eliminated, and `0`-coin/`1`-card Table Loot handling) before printing.
- **QR verification:** Generated as an ISO/IEC 18004 Version 3-L SVG encoding `https://darbar-court.onrender.com/`; verify with a phone camera before printing bulk copies.
- **Print typeface & foil vectors:** All `DARBAR` print lockups use the exact **Mirudhula v0.300** all-alt set (**`D.alt · A.alt · R.alt · B · A.alt · R.alt`**, [`i-scream-a-lot/mirudhula-typeface`](https://github.com/i-scream-a-lot/mirudhula-typeface)) in antique *zari* gold with **Rani Pink, Marigold Yellow, and all 6 Influence Card colors** (`Yuvaraj` purple, `Senapati` red, `Jasoos` emerald, `Mantri` sapphire, `Tahsildar` yellow, `Vetal` silver) exported as layered flattened SVGs under [`./print/`](./print/) (see [`BOX_DESIGN.md`](./BOX_DESIGN.md)).
