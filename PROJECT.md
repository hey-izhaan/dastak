# Dastak — "Ek Tap, Saman Wapas"

> **Wizard of Oz MVP & Marketing Campaign** — Fundamentals of Marketing (Iqra University)

## 1. Product Overview & Psychological Positioning
**Dastak** (*"Ek Tap, Saman Wapas"*) is a battery-free, subscription-free QR & NFC smart recovery tag for everyday essentials (keys, backpacks, laptops, and wallets).

### Core Psychological Insight
Dastak is **not** positioned as a defensive "anti-theft" tracker. It is built around everyday human psychology:
- **Most people who find a lost item don't want to keep it—they simply have no easy way to return it.**
- A set of keys or a backpack gives zero clues. Dastak removes the friction between an honest finder and the owner: one scan or tap opens a calm, 10-second return page that alerts the owner via masked SMS—no app download, no battery, and no exposed personal phone number.

---

## 2. Deliverables
- **Marketing Report (10–15 pages, 10 Marks)**: Due January 2 or January 9, 2027 (Times New Roman, 12pt body, 2.0 line spacing, APA referencing).
- **20–30 Minute Presentation + Live Demo (5 Marks)**: Visual slides + live phone scan demo in front of Miss Ammara.
- **30-Second Commercial Reel**: Shot on Sony ZV-E10 with 5 group members acting + custom motion graphics.
- **Brand & Digital Assets**:
  - 1 commercial brand landing page (`/`, no shop/checkout).
  - 6 hashed, non-indexed (`noindex`) secret tag recovery pages (`/t/<hash>/` — 5 for team members + 1 for Miss Ammara).
  - 3+ physical matte-obsidian PVC/acrylic prototype tags + 1 rigid box for hero photography & in-class pitch.
  - 2 social media launch posts.

---

## 3. "Wizard of Oz" Technical Architecture (Zero Auth, Zero Database)

### A. Main Brand Landing Page (`/`)
Pure static HTML5/CSS3/Vanilla JS (`index.html`, `styles.css`, `script.js`) showcasing the Dastak brand, psychological narrative, scroll-scrubbed QR assembly, 3D WebGL swinging lanyard badge, and waitlist CTA. **No e-commerce cart or checkout.**

### B. 6 Hashed `noindex` Tag Recovery Pages (`/t/<hash>/`)
Each tag points to a non-guessable hashed URL with `<meta name="robots" content="noindex, nofollow">` so search engines never index private recovery pages:
- **5 Team Member Tags** (e.g. `/t/8f3a9c12/`, `/t/4b7e2d90/`, `/t/c19a5f08/`, `/t/7d2b8e41/`, `/t/e50c3a67/`)
- **1 Teacher Demo Tag (Miss Ammara)** (e.g. `/t/9a1f6c34/`)

Each page includes:
1. Pre-configured lost item context (e.g., *"Found: Black University Backpack"*).
2. A simple 3-field return form:
   - **Finder's Name**
   - **Where did you find it?** (text input)
   - **Finder's Phone / WhatsApp**
3. **SMS Backend Trigger**: Submits via `fetch()` to the Cloudflare Worker relay connected to **SMS-Gate** (`api.sms-gate.app`), plus an optional secondary `wa.me` fallback button.

### C. SMS-Gate Local Pakistani SIM SMS Gateway
SMS-Gate (Android SMS Gateway — Cloud Server + mobile app) turns a dedicated Android phone with an active Pakistani SIM (Jazz, Zong, Ufone, or Telenor + Rs. 20–50 SMS bundle) into a private SMS gateway:
1. **Phone Setup**: Install SMS Gateway for Android (`sms-gate.app`), grant SMS permissions, disable battery optimization, and enable **Cloud server** (`api.sms-gate.app:443`) to get `USERNAME`, `PASSWORD`, and `DEVICE_ID`.
2. **Cloudflare Worker Relay (`worker/index.js`)**:
   - **Outbound (`POST /api/send`)**: Calls `POST https://api.sms-gate.app/3rdparty/v1/messages` with HTTP Basic Auth (`SMSGATE_USERNAME` / `SMSGATE_PASSWORD`) and JSON body:
     ```json
     {
       "textMessage": { "text": "DASTAK ALERT: Someone found your item! Location: ..." },
       "phoneNumbers": ["+923XXXXXXXXX"],
       "simNumber": 1,
       "deviceId": "YOUR_SMSGATE_DEVICE_ID"
     }
     ```
   - **Inbound (`POST /api/webhook`)**: Receives `sms:received` webhook events from SMS-Gate Cloud Server and stores owner replies in Cloudflare KV (`SESSIONS`).
3. **Demo Watch-Outs**: Keep the dedicated Dastak Android phone awake, charged, and connected to mobile data/Wi-Fi during the live class demo.

---

## 4. Physical Prototype Specs
- **Material**: Matte-obsidian (`#020C12`) vertical rounded PVC/acrylic tags with a top-center keyring hole.
- **Front (`card front.svg`)**: Steel-blue (`#083E5E`) tech circuit trim, sky-blue (`#7BC6FF`) `dastak™` wordmark, `"Tap or Scan to Return / No Battery Required"`.
- **Back (`Card Back.svg`)**: `"FOUND THIS? HELP IT GET HOME."`, white owner name pill, crisp white rounded-square QR code pointing to `/t/<hash>/`, `"Scan QR code or tap to notify owner anonymously"`.
- **Packaging**: 1 matte-black rigid box with printed sleeve for product photography and passing around in class.

---

## 5. Team Role Allocation & Timeline
- **Member 1 (Creative Director, Web & Motion Design)**: Builds the landing page + 6 hashed `/t/<hash>/` pages, shoots 30s Sony ZV-E10 reel, edits video/motion graphics, designs 2 social posts.
- **Member 2 (Industry & Competitive Analyst)**: Company Description, Industry Analysis, Competitor Comparison (`nfctap.pk`, `LifeTag.pk`, `Zpiek`), APA references.
- **Member 3 (Strategic Frameworks Lead)**: SWOT Analysis, Ansoff Matrix, Brand Portfolio Collection, BCG Matrix.
- **Member 4 (STP & Consumer Behavior Lead)**: 8-step Segmentation, Differentiated Targeting, Positioning statement, buyer personas.
- **Member 5 (4Ps, Budget & Event Calendar Lead)**: Product, Price (Rs. 1,199 justification), Place, Promotion, Launch Budget, Event Calendar (14th August, 11.11, Valentine's Day).

**Timeline**: Days 1–2 (Logo, 3–6 QR tags, web pages) → Days 3–4 (30s campus skit + product photos) → Days 5–7 (Video edit, social posts, 10–15 page report) → Day 8 (Presentation rehearsal + live SMS-Gate scan test).
