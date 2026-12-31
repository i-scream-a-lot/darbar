# Darbar (दरबार) — Royal Packaging & Box Design

Designed as a **magnetic clamshell rigid book box** inspired by heirloom Indian jewelry boxes and illuminated Mughal manuscripts—deep royal plum linen (`Pantone 209 C` / `#140b1e`), **antique *zari* gold foil stamping**, debossed **Jharokha arch**, and soft-touch matte lamination.

*(See also the [Physical Kit Visual Bill of Materials](./README.md) for all 8 in-box components.)*

---

## 1. Closed Box — 3D Hero View

![Darbar Magnetic Rigid Book Box — 3D Hero View](./box_01_hero_3d.png)

- **Front cover:** Soft-touch plum linen wrap framing a scalloped gold-foil **Jharokha arch window** over the candlelit *Diwan-i-Khas* backdrop with the 5 iconic court portraits fanned inside (`Yuvaraj`, Chola `Senapati`, Northeast `Tahsildar`, `Jasoos`, and `Vetal`).
- **Closure:** Concealed **2× neodymium magnets** behind a brass clasp accent tab so sleeved cards and 75 coins stay sealed in travel bags.
- **Shelf presence:** Vertical gold-foil `DARBAR` spine with lotus crest and instant `2–6P · 15–25M · 12+` readouts.

---

## 2. Back-of-Box Retail Panel & Spine

![Darbar Back-of-Box Retail Panel and Side Spine](./box_02_back_panel.png)

- Leads with the signature victory line **“Hoon main Samrat.”**, a tight elevator pitch, and an **8-thumbnail visual flat-lay** of every component inside.
- Integrates the **Companion App QR code** (`https://darbar-court.onrender.com/`) beside standard retail compliance marks (**`0–3` small-parts warning**, **placeholder UPC/EAN barcode**, FSC greyboard note, and SKU).

---

## 3. Open Box & 4-Bay Velvet Insert Tray

![Darbar Open Clamshell Box and 4-Bay Velvet Insert Tray](./box_03_open_insert.png)

- **Inside lid:** Printed gold *zari* damask pattern (matching [`public/assets/cards/card-back.jpg`](../public/assets/cards/card-back.jpg)) with embossed `DARBAR · दरबार` and *“Hoon main Samrat.”* welcome decree.
- **Insert material:** Flocked deep-plum velvet over rigid tray (Collector's) or recyclable molded paper-pulp (Standard) with **finger-scoop notches** so nothing jams:
  - **Bay 1:** Sleeved-fit deck well (`68 × 94 × 24 mm` Poker) for `21 + 3` Role Cards + Companion QR Card.
  - **Bay 2:** `6×` House Reference Mats + `16 pp` Rulebook (either landscape `176 × 96 mm` inside Bay 2, or full `120 × 170 mm` resting flat across the top recessed lip above Bays 1–3).
  - **Bay 3:** Crimson velvet *potli* holding `75`-value Mohur coins alongside the circular **Escrow Ring**.
  - **Bay 4:** Padded **velvet ring-roll cushion strip** holding all **6 adjustable House Signet Rings** (`Ruby`–`Coral`) upright + 1 wider ruby-cabochon **Samrat Lotus-Crown Ring** slot (turning the unboxing into a real Indian heirloom jewelry box).

---

## 4. Flat Dieline & Production Specification

![Darbar Flat Rigid Book-Box Dieline and SKU Comparison](./box_04_dieline_spec.png)

| Spec | Tier 1 · Standard Travel | Tier 2 · Collector's Tarot |
| --- | --- | --- |
| **Outer Size (`H × W × D`)** | **`185 × 135 × 52 mm`** (`~7.3 × 5.3 × 2.0 in`) | **`225 × 165 × 62 mm`** (`~8.9 × 6.5 × 2.4 in`) |
| **Inner Cavity** | `179 × 129 × 46 mm` | `219 × 159 × 56 mm` |
| **Board Stock** | `2.0 mm` rigid FSC greyboard | `2.5 mm` rigid FSC greyboard + brass corner caps |
| **Outer Wrap** | `157 gsm` soft-touch matte (`Pantone 209 C` plum) | Textured linen wrap + spot UV *jali* pattern |
| **Foil / Finish** | Antique gold hot-foil stamp + debossed title | Gold foil + multi-level emboss + ribbon lift |
| **Card Format** | Poker (`63.5 × 88 mm`, sleeved-friendly well) | Tarot (`70 × 120 mm`, gilded edges, sleeved-fit) |
| **Coins & Extras** | `75`-value punchboard in velvet *potli* | Stamped brass Mohurs + folded cloth runner |

## Print Typography & Foil-Die Vectors (`Mirudhula v0.300` — All-Alt + Influence Card Colors)

All physical print `DARBAR` titles, spines, rulebook cover, and QR companion card use the exact **Mirudhula** (`v0.300`) Madhubani figurative display typeface from [`i-scream-a-lot/mirudhula-typeface`](https://github.com/i-scream-a-lot/mirudhula-typeface) with **`D.alt · A.alt · R.alt · B · A.alt · R.alt`** (`ss01` alternates on **`D`**, both **`A`s**, and both **`R`s**; base `B` since Mirudhula has no `B.alt`). Antique *zari* gold remains dominant while discrete attire paths carry **Rani Pink**, **Marigold Yellow**, and all **6 Influence Card role colors** from [`public/js/cardRenderer.js`](../public/js/cardRenderer.js): **`Yuvaraj` Purple** (`#a855f7`), **`Senapati` Crimson Red** (`#ef4444`), **`Jasoos` Emerald** (`#10b981`), **`Mantri` Sapphire Blue** (`#3b82f6`), **`Tahsildar` Yellow** (`#fde047`), and **`Vetal` Moonlit Silver** (`#cbd5e1`).

In commercial rigid-box printing, run **1× antique gold hot-foil pass** using the solid `-die.svg` plate + **CMYK / spot-UV color pass** over the named SVG layers (`layer-attire-pink`, `layer-attire-purple`, `layer-attire-yellow`, `layer-attire-red`, `layer-attire-emerald`, `layer-attire-sapphire`, `layer-attire-silver`). All SVGs under [`./print/`](./print/) are flattened Y-down pure vectors (zero negative-scale matrices):

| File | Variant | Intended Use |
| --- | --- | --- |
| [`print/darbar-wordmark-mirudhula-alt-gold-color.svg`](./print/darbar-wordmark-mirudhula-alt-gold-color.svg) | **Primary:** All-alt gold + pink/purple/yellow + all 6 card colors | Box cover, inner lid, QR card & digital mockups |
| [`print/darbar-wordmark-mirudhula-alt-gold.svg`](./print/darbar-wordmark-mirudhula-alt-gold.svg) | All-alt pure antique zari gold | Single-foil backup lockup |
| [`print/darbar-wordmark-mirudhula-alt-die.svg`](./print/darbar-wordmark-mirudhula-alt-die.svg) | Solid `#000000` positive mask (all-alt) | Hot-foil brass stamping / emboss die plate |
| [`print/darbar-wordmark-mirudhula-alt-dark.svg`](./print/darbar-wordmark-mirudhula-alt-dark.svg) | Espresso bronze `#451a03` (all-alt) | Light parchment interiors & rulebook headers |
| [`print/darbar-spine-mirudhula-alt-gold-color.svg`](./print/darbar-spine-mirudhula-alt-gold-color.svg) | Vertical stacked spine, gold + card-color attire | Box spine preview & print pass |
| [`print/darbar-spine-mirudhula-alt-gold.svg`](./print/darbar-spine-mirudhula-alt-gold.svg) | Vertical stacked spine, pure zari gold | Single-foil spine backup |
| [`print/darbar-spine-mirudhula-alt-die.svg`](./print/darbar-spine-mirudhula-alt-die.svg) | Solid `#000000` vertical stacked spine | Box spine foil-die tooling |

> **Pre-production check:** Confirm final card sleeve thickness, metal vs. punchboard coin height, and real UPC/EAN barcode (the barcode shown in the mockup is a placeholder). Request **one physical white dummy + one printed wet proof** to verify magnet pull strength, foil registration, and zero coin rattle during shipping.
