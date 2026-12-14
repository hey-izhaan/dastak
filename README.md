# Dastak

Static landing page and `noindex` QR/NFC item recovery pages for **Dastak** (*"Ek Tap, Saman Wapas"*), a battery-free, subscription-free smart recovery tag MVP.

## Project Structure

```text
dastak/
├── index.html                  # Main brand landing page
├── privacy/
│   └── index.html              # Privacy policy page
├── t/
│   ├── recovery.css            # Shared recovery page styles
│   ├── recovery.js             # Form submission & masked SMS webhook handler
│   └── <tag-id>/index.html     # 6 noindex hashed item recovery pages
├── assets/
│   ├── brand/                  # Logo and canonical front/back tag SVGs
│   ├── css/                    # Design tokens, layout, and button styles
│   ├── images/                 # Product, lifestyle, and device mockup imagery
│   └── js/                     # Scroll-scrubbed QR & 3D WebGL lanyard logic
├── AGENTS.md                   # Engineering & design rules
├── PROJECT.md                  # MVP brief & SMS-Gate SMS gateway blueprint
└── README.md
```

## Local Development

Serve locally with Python (or any static file server):

```bash
python -m http.server 8080 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8080/`.
