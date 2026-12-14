# AGENTS.md — Engineering & Design Rules for Dastak

## 1. Project Identity & Scope
- **Project**: **Dastak (*"Ek Tap, Saman Wapas"*)** — static "Wizard of Oz" MVP for a battery-free, subscription-free QR & NFC smart recovery tag.
- **Tech Stack**: Pure semantic **HTML5 + CSS3 + minimal Vanilla JS** (no React/Vue/Next.js, no backend server, no database, no user authentication).
- **No Shop / No Checkout**: Do **not** add e-commerce carts, checkout flows, or shop UI to the main landing page (`/`).
- **Positioning**: Frame copy around **human psychology**—most finders don't want to keep lost items; they simply lack an effortless, private way to return them. Avoid defensive "anti-theft" phrasing.

---

## 2. Design System & Visual Rules (`styles.css`)
- **Typography**: Always use `"Helvetica Neue", Helvetica, Arial, sans-serif`. Use `rem` and `clamp()` for sizing, `text-wrap: balance` on headings, and `text-wrap: pretty` on body copy.
- **Spacing & `clip-path` Tokens**:
  - `--page-gutter: 1rem` (no section touches the left, right, or bottom viewport edges; `body` uses `padding-block: var(--section-gap) var(--page-gutter)`).
  - `--section-gap: 0.75rem` between sections.
  - `--content-max: 74rem` for contained inner content and the 6 Bento cards.
  - `--radius-section: 1.5rem` with `clip-path: inset(0 round var(--radius-section))`.
  - `--border-subtle: 1px solid rgba(0, 0, 0, 0.035)` and `--border-subtle-dark: 1px solid rgba(255, 255, 255, 0.05)`.
- **Full-Width vs. Contained**: All main sections span full width inside `--page-gutter` (with inner content capped at `--content-max`), **except** the 6 Bento cards (Sections 4, 7, 8) which remain in a `2`-column `--content-max` grid.
- **Buttons**: Reuse `.btn--primary` (dark `#0a0a0b` pill with yellow `#f6df52` `.btn__badge`, `min-block-size: 3.125rem`) and `.btn--secondary`.
- **Mobile Mockups**: Maintain a true `9 / 19.5` mobile aspect ratio on `.phone-frame`.
- **Brand Assets**:
  - `logo.svg` has white paths—apply `.brand-logo--dark` (`filter: brightness(0)`) on light surfaces.
  - `card front.svg` and `Card Back.svg` (`766×1338`) are the canonical tag artwork.
  - `dastak-tag-hero.jpg`, `dastak-tag-lifestyle.jpg`, and `waitlist-bg.jpg` (top-aligned) are the canonical photographic assets.

---

## 3. Hashed `noindex` Tag Pages (`/t/<hash>/`) & Secrets Hygiene
- **Mandatory `noindex`**: Every `/t/<hash>/index.html` recovery page **must** include:
  ```html
  <meta name="robots" content="noindex, nofollow">
  ```
- **No Committed Secrets**: Never commit real SMS-Gate credentials (`SMSGATE_USERNAME`, `SMSGATE_PASSWORD`, `SMSGATE_DEVICE_ID`), private webhook URLs, or personal teammate phone numbers (`+92...`) into Git-tracked files. Use placeholders (`YOUR_SMSGATE_USERNAME`, `YOUR_SMSGATE_DEVICE_ID`, `+923XXXXXXXXX`) in tracked templates.

---

## 4. Verification Workflow
1. Serve locally: `python -m http.server 8080 --bind 127.0.0.1`
2. Verify in headless Chromium (Playwright) at **Desktop (`1440×900`)** and **Mobile (`375×812`)**:
   - Zero console/page errors (`ERRORS: []`).
   - Zero horizontal overflow (`scrollWidth <= clientWidth`).
   - Inspect captured screenshots visually before reporting completion.
