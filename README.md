# wiki-birthday

> Turn any birthday into a curated Wikipedia bundle — notable births, events, and a personalised birthday wish — downloadable as a beautiful PDF.

Live at [azoodle.com](https://azoodle.com/tools/wikibirthday)

---

## Overview

WikiBirthday turns any birthday into a curated, magazine-quality bundle of Wikipedia articles — the famous people, historical events, cultural moments, and Wikipedia articles first created on that date. Add a personalised birthday wish, upload up to 2 photos, and generate a beautiful PDF to share via WhatsApp, iMessage, or AirDrop. Everything runs in the browser — no backend, no accounts, completely free.

---

## Features

- Date picker pre-filled with today (month + day + optional birth year + optional recipient name)
- Day-of-week badge: "Born on a Tuesday · Turning 34 this year"
- Wikipedia "On This Day" bundle with four categories:
  - Notable Births
  - Historical Events
  - Notable Passings
  - Observances
- "The World in [Year]" category via Wikipedia search API (when birth year is provided)
- "Articles born on this day" — Wikipedia articles first created on the exact birth date (2001 onwards)
- Total number of articles scales to the person's current age, distributed proportionally across categories
- 4 tone templates for the birthday wish: Heartfelt, Witty, Poetic, Grand
- Photo upload (up to 2 photos, displayed with sepia filter)
- Live wish card preview (dark editorial card)
- jsPDF browser-side PDF generation (A4, editorial layout, cream/gold/ink colour palette)
- Web Share API for native share sheet (WhatsApp, iMessage, AirDrop, Mail) on mobile
- Download PDF fallback on desktop
- No backend required — all data fetching happens in the browser via Next.js API route proxies

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 14 App Router |
| Language | TypeScript |
| Styling | Tailwind CSS |
| PDF generation | jsPDF (browser-side) |
| Wikipedia data | Wikipedia REST API (`/api/rest_v1/feed/onthisday/`) |
| Wikipedia search | MediaWiki API |
| Share | Web Share API (with clipboard fallback) |

---

## Source Files

```
src/
  app/
    tools/
      wikibirthday/
        page.tsx          # Full tool component (date picker, bundle, wish card, PDF export)
    api/
      wiki-rest/
        route.ts          # Proxy to Wikipedia REST API (feed/onthisday, etc.)
      wiki/
        route.ts          # Proxy to Wikipedia MediaWiki API
      pageviews/
        route.ts          # Proxy to Wikimedia Pageviews API
```

---

## How to Integrate into a Next.js Project

1. Copy the `src/` directory contents into your Next.js 14 App Router project.
2. Install jsPDF:
   ```bash
   npm install jspdf
   ```
3. No environment variables are required.
4. The component imports a `Footer` from `@/components/Footer` — replace with your own or remove.
5. The component uses Google Fonts (Playfair Display, Cormorant Garamond, Jost). Add them to your `layout.tsx` or `_document.tsx`, or replace the font references.

### CSS Variables Used

```css
:root {
  --cream: #F5F2EA;
  --sand: #D4C8B0;
  --terracotta: #A85D3C;
  --deep-brown: #3E2A1E;
  --mid-brown: #6B4F3A;
  --text-light: #9A8878;
  --warm-white: #FDFAF5;
}
```

---

## Wikipedia API Attribution

This project uses:
- The [Wikipedia REST API](https://en.wikipedia.org/api/rest_v1/) (`/feed/onthisday/`) for historical events and births
- The [Wikipedia MediaWiki API](https://www.mediawiki.org/wiki/API:Main_page) for article search
- The [Wikimedia Pageviews API](https://wikitech.wikimedia.org/wiki/Analytics/AQS/Pageviews) for article view counts

Wikipedia content is licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

---

## License

MIT License

Copyright (c) 2024 azeus

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
