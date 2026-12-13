# Design Map

## Spacing Scale
2px · 4px (base, 241 uses) · 8px · 12px · 16px (between home blocks) · 24px · 32px

## Font Hierarchy
- Family: PP Object Sans (single family, 100% of nodes)
- 20px / 500 — section titles ("Rappi Corrientazos")
- 16px / 700 — prices
- 16px / 400 — nav, tile labels
- 14px / 400 — product names (most used)
- 12px / 500 — merchant name
- 10px / 400 — ETA ("35 min")

## Color Palette
- #F7F8F9 page background (12.9% area) · #FFFFFF surface (72.1%) · #ECEFF3 neutral panels (10%)
- #000000 primary text · #464D59 secondary · #919AAA tertiary (cool-tinted grays)
- #34C85A add / primary action (1.1%) · #FBDC25 brand yellow (0.7%)
- #FFF6F1 Restaurantes tile · mint ~#DDF3F0 Mercado tile

## Image Ratios
- Product photo 1:1 (~136px)
- Category 3D object 1:1 (80–185px)

## Component Tokens
- Radius: 9999px pill (buttons, search, +), 16px (tiles, cards), 32px (hero category blocks), 8px (small)
- Shadows: 0 6px 14px rgba(33,34,36,.08) floating; 0 -2px 8px rgba(33,34,36,.06) sticky bottom
- Grid: 960px container, 24px side padding; footer 3×288px, gap 24/32px
- Motion: color/bg 300ms cubic-bezier(.4,0,.2,1); opacity 200ms; transform 150ms; reduced-motion respected; focus-visible present
- Add button: 32px green circle with white +, overlapping the photo's top-right corner

---

# Taste DNA

### Weight carries the hierarchy, not size
- **Trigger**: When a product card must show price, dish, merchant and ETA in 136px of width
- **Decision**: Chose a 10/12/14/16/20px scale with 700 weight on price over large display headlines
- **Reason**: In a scrolling carousel the price triggers the decision; a bold 16px price reads faster than a big dish name
- **Evidence**: 14px ×141, 12px ×129; prices at 700; max size 20px

### Green means add, nothing else
- **Trigger**: When choosing where the accent appears
- **Decision**: Reserved #34C85A for the circular + and primary CTA over tinting headers, links or backgrounds
- **Reason**: A hungry user scans for one action; a single-meaning color makes every card a one-tap target
- **Evidence**: 1.1% of surface; 47 uses, all actionable

### The photo is the card (restraint)
- **Trigger**: When framing dozens of products per screen
- **Decision**: Borderless, shadowless product blocks on white over elevated bordered cards
- **Reason**: Food photos already bring color and texture; a frame competes with the dish
- **Evidence**: no shadows on product tiles; only 4 elements with a .08 shadow; 1:1 photos

### Playful objects only at the doorway
- **Trigger**: When introducing categories
- **Decision**: 3D illustrated objects on pastel 32px blocks at entry level, strictly photographic product rows below
- **Reason**: Personality at the top builds memory; the product layer stays factual so prices feel trustworthy
- **Evidence**: #FFF6F1 / mint tiles, 32px radius; 3D renders 80–185px; real photos in rows
