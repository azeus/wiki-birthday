'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import Footer from '@/components/Footer'

// ── Types ──────────────────────────────────────────────────────────────────

type Phase = 'idle' | 'loading' | 'bundle'

interface WikiArticle {
  title: string
  extract: string
  year?: number
  thumbnailUrl?: string
  pageUrl: string
}

interface WikiCategory {
  key: string
  title: string
  articles: WikiArticle[]
}

interface PhotoFile {
  previewUrl: string
  dataUrl: string
}

type ToneKey = 'Heartfelt' | 'Witty' | 'Poetic' | 'Grand'

// ── Constants ──────────────────────────────────────────────────────────────

const MONTHS_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

const LOADING_MESSAGES = [
  'Searching the archives for this date\u2026',
  'Consulting Wikipedia\u2019s historical records\u2026',
  'Curating births, events & discoveries\u2026',
  'Composing your birthday edition\u2026',
]

const TONE_TEMPLATES: Record<ToneKey, (month: number, day: number, name?: string) => string> = {
  Heartfelt: (month, day, name) =>
    `On this day, ${MONTHS_FULL[month - 1]} ${ordinal(day)}, the world became a little brighter${name ? ` when ${name} arrived` : ''}. Every year this date rolls around, it carries with it the warmth of everything you mean to the people around you. Wishing you a birthday full of the same joy you bring to others.`,
  Witty: (month, day, name) =>
    `Congratulations on completing yet another successful trip around the sun! ${name ? `${name}, you` : 'You'} made it to ${MONTHS_FULL[month - 1]} ${ordinal(day)} once again \u2014 statistically impressive. Here's to another year of pretending to have it all figured out.`,
  Poetic: (month, day, name) =>
    `${MONTHS_FULL[month - 1]} ${ordinal(day)} \u2014 a date the stars have always known. ${name ? `${name}, you` : 'You'} arrived like a sentence the universe had been composing for centuries. May this birthday find you luminous, unhurried, and deeply at home in your own story.`,
  Grand: (month, day, name) =>
    `On ${MONTHS_FULL[month - 1]} ${ordinal(day)}, history paused to make room for${name ? ` ${name}` : ' you'}. Empires have risen and fallen on dates less remarkable. Today, the historical record expands once more. Many happy returns of this most significant day.`,
}

// ── Helpers ────────────────────────────────────────────────────────────────

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

function dayOfWeek(month: number, day: number, year?: number): string {
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  const y = year ?? new Date().getFullYear()
  const d = new Date(y, month - 1, day)
  return DAYS[d.getDay()]
}

function calcAge(birthYear: number): number {
  return new Date().getFullYear() - birthYear
}

function daysInMonth(month: number, year?: number): number {
  const y = year ?? new Date().getFullYear()
  return new Date(y, month, 0).getDate()
}

async function fileToDataUrl(file: File, maxW = 800): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const img = new Image()
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width)
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/jpeg', 0.85))
      }
      img.onerror = reject
      img.src = e.target?.result as string
    }
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

// ── Wikipedia data fetching ────────────────────────────────────────────────

const BLOCKED_WORDS = ['assassinated', 'executed', 'murdered', 'massacre']

// Fetch Wikipedia articles that were first created on a specific date
async function fetchArticlesCreatedOnDate(
  year: number, month: number, day: number,
  limit: number,
  seenUrls: Set<string>,
): Promise<WikiArticle[]> {
  if (limit <= 0) return []
  const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  try {
    // logevents?letype=create returns the creation log for a given date range
    const logRes = await fetch(
      `/api/wiki?action=query&list=logevents&letype=create&lenamespace=0` +
      `&lestart=${dateStr}T23:59:59Z&leend=${dateStr}T00:00:00Z&lelimit=50&leprop=title|timestamp`,
    )
    const logData = await logRes.json() as { query?: { logevents?: { title: string }[] } }
    const events = logData.query?.logevents ?? []

    const candidates: string[] = []
    for (const ev of events) {
      const title = ev.title
      const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`
      if (title && !seenUrls.has(url) && !candidates.includes(title)) {
        candidates.push(title)
      }
      if (candidates.length >= Math.min(limit * 4, 40)) break
    }
    if (candidates.length === 0) return []

    // Batch-fetch extracts + thumbnails for all candidates at once
    const joined = candidates.map(t => encodeURIComponent(t)).join('|')
    const batchRes = await fetch(
      `/api/wiki?action=query&prop=extracts|pageimages&exintro=1&explaintext=1` +
      `&exsentences=2&pithumbsize=300&titles=${joined}`,
    )
    const batchData = await batchRes.json() as { query?: { pages?: Record<string, any> } }
    const pages = Object.values(batchData.query?.pages ?? {})

    const articles: WikiArticle[] = []
    for (const page of pages) {
      if (articles.length >= limit) break
      if (page.missing) continue
      const extract = (page.extract as string | undefined)?.trim() ?? ''
      if (extract.length < 80) continue
      const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title as string)}`
      if (seenUrls.has(pageUrl)) continue
      seenUrls.add(pageUrl)
      articles.push({
        title:        page.title as string,
        extract:      extract.slice(0, 280),
        thumbnailUrl: (page.thumbnail as any)?.source as string | undefined,
        pageUrl,
      })
    }
    return articles
  } catch { return [] }
}

function parseEntry(entry: Record<string, unknown>): WikiArticle | null {
  const pages = entry.pages as Record<string, unknown>[] | undefined
  if (!pages || pages.length === 0) return null
  const page = pages[0] as Record<string, unknown>
  const rawExtract = (page.extract as string | undefined) || (entry.text as string | undefined) || ''
  const extract = rawExtract.slice(0, 280)
  if (extract.length < 80) return null
  const title = (page.title as string) || ''
  const thumbnail = page.thumbnail as Record<string, unknown> | undefined
  const contentUrls = page.content_urls as Record<string, Record<string, string>> | undefined
  return {
    title,
    extract,
    year: typeof entry.year === 'number' ? entry.year : undefined,
    thumbnailUrl: thumbnail?.source as string | undefined,
    pageUrl: contentUrls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`,
  }
}

async function buildBundle(month: number, day: number, year?: number): Promise<WikiCategory[]> {
  const MM = String(month).padStart(2, '0')
  const DD = String(day).padStart(2, '0')

  // If we know the age, scale all category limits so total articles = age
  const age = year && calcAge(year) > 0 ? calcAge(year) : null
  const lim = (frac: number, min: number) =>
    age ? Math.max(min, Math.round(age * frac)) : (min === 1 ? 3 : 5)

  const maxBirths   = lim(0.28, 1)
  const maxEvents   = lim(0.28, 1)
  const maxDeaths   = lim(0.10, 1)
  const maxHolidays = lim(0.08, 1)
  const maxWorld    = lim(0.15, 1)

  const restRes = await fetch(`/api/wiki-rest?path=feed/onthisday/all/${MM}/${DD}`)
  if (!restRes.ok) throw new Error('Failed to fetch Wikipedia data')
  const restData = await restRes.json() as Record<string, unknown[]>

  const seenUrls = new Set<string>()

  function processCategory(
    key: string,
    title: string,
    entries: unknown[],
    maxItems: number,
    filterFn?: (a: WikiArticle) => boolean,
    sortFn?: (a: WikiArticle, b: WikiArticle) => number,
  ): WikiCategory | null {
    const raw = (entries || []) as Record<string, unknown>[]
    let articles: WikiArticle[] = []
    for (const entry of raw) {
      const article = parseEntry(entry)
      if (!article) continue
      if (seenUrls.has(article.pageUrl)) continue
      if (filterFn && !filterFn(article)) continue
      seenUrls.add(article.pageUrl)
      articles.push(article)
    }
    if (sortFn) articles = articles.sort(sortFn)
    articles = articles.slice(0, maxItems)
    if (articles.length === 0) return null
    return { key, title, articles }
  }

  const deathsFilter = (a: WikiArticle) =>
    !BLOCKED_WORDS.some(w => a.extract.toLowerCase().includes(w))

  const birthsSort = (a: WikiArticle, b: WikiArticle) => {
    const aScore = (a.thumbnailUrl ? 0 : 1) + a.title.length
    const bScore = (b.thumbnailUrl ? 0 : 1) + b.title.length
    return aScore - bScore
  }

  const categories: WikiCategory[] = []

  const births = processCategory('births', 'Born on this day', restData.births || [], maxBirths, undefined, birthsSort)
  if (births) categories.push(births)

  const events = processCategory('events', 'Events on this day', restData.events || [], maxEvents)
  if (events) categories.push(events)

  const deaths = processCategory('deaths', 'Also on this day', restData.deaths || [], maxDeaths, deathsFilter)
  if (deaths) categories.push(deaths)

  const holidays = processCategory('holidays', 'Observed on this day', restData.holidays || [], maxHolidays)
  if (holidays) categories.push(holidays)

  if (year) {
    try {
      const searchRes = await fetch(
        `/api/wiki?action=query&list=search&srsearch=${encodeURIComponent(`${year} events history`)}&srlimit=12`,
      )
      const searchData = await searchRes.json() as { query?: { search?: { title: string; snippet: string }[] } }
      const searchResults = searchData?.query?.search || []
      const worldArticles: WikiArticle[] = []
      for (const item of searchResults) {
        const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title)}`
        if (seenUrls.has(pageUrl)) continue
        const extract = item.snippet.replace(/<[^>]+>/g, '').slice(0, 280)
        if (extract.length < 80) continue
        seenUrls.add(pageUrl)
        worldArticles.push({ title: item.title, extract, year, pageUrl })
        if (worldArticles.length >= maxWorld) break
      }
      if (worldArticles.length > 0) {
        categories.push({ key: 'world', title: `The World in ${year}`, articles: worldArticles })
      }
    } catch { /* optional — skip silently */ }
  }

  // "Articles born on this day" — Wikipedia articles first created on the birth date
  // Only meaningful when we have a year (exact date) and it's in the Wikipedia era (2001+)
  if (year && year >= 2001) {
    const currentTotal = categories.reduce((s, c) => s + c.articles.length, 0)
    const needed = age ? Math.max(0, age - currentTotal) : 5
    if (needed > 0) {
      const created = await fetchArticlesCreatedOnDate(year, month, day, needed + 5, seenUrls)
      if (created.length > 0) {
        categories.push({
          key:      'created',
          title:    `Articles born on ${MONTHS_FULL[month - 1]} ${ordinal(day)}, ${year}`,
          articles: created.slice(0, needed),
        })
      }
    }
  }

  // Final trim: if total exceeds age, remove from the back of smaller categories
  if (age) {
    let total = categories.reduce((s, c) => s + c.articles.length, 0)
    for (let i = categories.length - 1; i >= 0 && total > age; i--) {
      const excess = total - age
      const canTrim = Math.min(excess, categories[i].articles.length - 1)
      if (canTrim > 0) {
        categories[i].articles = categories[i].articles.slice(0, -canTrim)
        total -= canTrim
      }
    }
  }

  return categories
}

// ── PDF generation ─────────────────────────────────────────────────────────

async function generatePDF(
  input: { month: number; day: number; year?: number; name?: string },
  categories: WikiCategory[],
  wish: string,
  fromName: string,
  photos: PhotoFile[],
): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

  const W = 210
  const MARGIN = 16
  const CONTENT_W = W - MARGIN * 2
  const CREAM_R = 245, CREAM_G = 240, CREAM_B = 232
  const GOLD_R = 184, GOLD_G = 149, GOLD_B = 74
  const INK_R = 26, INK_G = 23, INK_B = 20
  const CHAR_R = 44, CHAR_G = 40, CHAR_B = 37

  let y = 0

  function newPageIfNeeded(need = 20) {
    if (y > 240 - need) {
      doc.addPage()
      y = MARGIN
    }
  }

  function rule(r = GOLD_R, g = GOLD_G, b = GOLD_B, thickness = 0.3) {
    doc.setDrawColor(r, g, b)
    doc.setLineWidth(thickness)
    doc.line(MARGIN, y, W - MARGIN, y)
    y += 3
  }

  // Background
  doc.setFillColor(CREAM_R, CREAM_G, CREAM_B)
  doc.rect(0, 0, W, 297, 'F')
  y = MARGIN

  // Header
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(GOLD_R, GOLD_G, GOLD_B)
  doc.text('WIKIBIRTHDAY', W / 2, y, { align: 'center' })
  y += 4
  rule()

  // Date line
  const monthName = MONTHS_FULL[input.month - 1]
  const dateStr = input.year
    ? `${monthName} ${ordinal(input.day)}, ${input.year}`
    : `${monthName} ${ordinal(input.day)}`
  doc.setFont('times', 'bold')
  doc.setFontSize(28)
  doc.setTextColor(INK_R, INK_G, INK_B)
  doc.text(dateStr, W / 2, y + 10, { align: 'center' })
  y += 14

  // Day of week badge
  const dow = dayOfWeek(input.month, input.day, input.year)
  const badge = input.year
    ? `Born on a ${dow}  \u00B7  Turning ${calcAge(input.year)} this year`
    : `Falls on a ${dow} this year`
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7)
  doc.setTextColor(GOLD_R, GOLD_G, GOLD_B)
  doc.text(badge.toUpperCase(), W / 2, y, { align: 'center' })
  y += 5
  rule()

  // Wish card
  if (wish.trim()) {
    newPageIfNeeded(50)
    const cardH = photos.length > 0 ? 58 : 44
    doc.setFillColor(CHAR_R, CHAR_G, CHAR_B)
    doc.rect(MARGIN, y, CONTENT_W, cardH, 'F')

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.setTextColor(GOLD_R, GOLD_G, GOLD_B)
    const fromLabel = fromName ? `FROM ${fromName.toUpperCase()}` : 'A BIRTHDAY WISH'
    doc.text(fromLabel, MARGIN + 6, y + 8)

    doc.setFont('times', 'italic')
    doc.setFontSize(11)
    doc.setTextColor(245, 240, 232)
    const wishLines = doc.splitTextToSize(wish, CONTENT_W - 12)
    const displayLines = wishLines.slice(0, 4)
    doc.text(displayLines, MARGIN + 6, y + 16)

    if (photos.length > 0) {
      let px = MARGIN + 6
      const py = y + cardH - 38
      for (const photo of photos.slice(0, 2)) {
        try {
          doc.addImage(photo.dataUrl, 'JPEG', px, py, 36, 28)
        } catch {
          // Skip photo if it fails to embed
        }
        px += 40
      }
    }
    y += cardH + 4
    rule()
  }

  // "A Birthday Edition for" label
  if (input.name) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.setTextColor(GOLD_R, GOLD_G, GOLD_B)
    doc.text(`A BIRTHDAY EDITION FOR ${input.name.toUpperCase()}`, W / 2, y, { align: 'center' })
    y += 6
    rule()
  }

  // Articles
  const displayCats = categories.slice(0, 4)
  for (const cat of displayCats) {
    newPageIfNeeded(40)
    // Category label
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.setTextColor(GOLD_R, GOLD_G, GOLD_B)
    doc.text(cat.title.toUpperCase(), MARGIN, y)
    y += 5

    const article = cat.articles[0]
    if (!article) continue

    // Article title
    newPageIfNeeded(30)
    doc.setFont('times', 'bold')
    doc.setFontSize(16)
    doc.setTextColor(INK_R, INK_G, INK_B)
    const titleLines = doc.splitTextToSize(article.title, CONTENT_W)
    doc.text(titleLines.slice(0, 2), MARGIN, y)
    y += titleLines.slice(0, 2).length * 6 + 2

    // Extract
    doc.setFont('times', 'italic')
    doc.setFontSize(10)
    doc.setTextColor(CHAR_R, CHAR_G, CHAR_B)
    const extractLines = doc.splitTextToSize(article.extract, CONTENT_W)
    doc.text(extractLines.slice(0, 3), MARGIN, y)
    y += extractLines.slice(0, 3).length * 4 + 3

    // Wikipedia URL
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.setTextColor(120, 110, 100)
    doc.text(article.pageUrl, MARGIN, y)
    y += 5

    rule(180, 170, 155, 0.2)
  }

  // Footer
  newPageIfNeeded(12)
  const totalPages = (doc as unknown as { internal: { getNumberOfPages: () => number } }).internal.getNumberOfPages()
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(6)
    doc.setTextColor(150, 140, 130)
    doc.text('Content sourced from Wikipedia \u00B7 CC BY-SA 4.0', MARGIN, 290)
    doc.text('WikiBirthday \u00B7 azoodle.com', W - MARGIN, 290, { align: 'right' })
  }

  return doc.output('blob')
}

// ── Share / Download ───────────────────────────────────────────────────────

async function shareOrDownload(blob: Blob, name?: string, month?: number, day?: number) {
  const nameSlug = name ? name.toLowerCase().replace(/\s+/g, '-') : 'birthday'
  const monthName = month ? MONTHS_FULL[month - 1].toLowerCase() : 'date'
  const filename = `birthday-${nameSlug}-${monthName}-${day ?? ''}.pdf`

  const file = new File([blob], filename, { type: 'application/pdf' })

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file], title: 'WikiBirthday', text: 'A curated birthday edition from WikiBirthday' })
      return
    } catch {
      // Fall through to download
    }
  }

  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

// ── Sub-components ─────────────────────────────────────────────────────────

function DayOfWeekBadge({ month, day, year }: { month: number; day: number; year?: number }) {
  const dow = dayOfWeek(month, day, year)
  const text = year
    ? `Born on a ${dow} \u00B7 Turning ${calcAge(year)} this year`
    : `Falls on a ${dow} this year`
  return (
    <p
      style={{ color: 'var(--terracotta)', fontFamily: 'var(--font-cormorant), Georgia, serif' }}
      className="text-center text-[15px] italic mt-2"
    >
      {text}
    </p>
  )
}

function LoadingState({ msgIdx }: { msgIdx: number }) {
  const msg = LOADING_MESSAGES[msgIdx % LOADING_MESSAGES.length]
  return (
    <div className="flex flex-col items-center gap-6 py-20">
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.3; transform: scale(0.7); }
        }
      `}</style>
      <div className="flex gap-2">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            style={{
              display: 'inline-block',
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: 'var(--terracotta)',
              animation: 'pulse 1.2s ease-in-out infinite',
              animationDelay: `${i * 0.2}s`,
            }}
          />
        ))}
      </div>
      <p
        style={{
          fontFamily: 'var(--font-cormorant), Georgia, serif',
          color: 'var(--text-light)',
        }}
        className="text-[18px] italic text-center"
      >
        {msg}
      </p>
    </div>
  )
}

function ArticleCard({ article, featured = false }: { article: WikiArticle; featured?: boolean }) {
  if (featured) {
    return (
      <div
        className="flex gap-4 p-5"
        style={{ background: 'white', border: '1px solid var(--sand)' }}
      >
        <div className="flex-1 min-w-0">
          {article.year !== undefined && (
            <p
              className="text-[11px] uppercase tracking-widest mb-1"
              style={{
                fontFamily: 'var(--font-jost), sans-serif',
                color: 'var(--terracotta)',
                fontVariant: 'small-caps',
              }}
            >
              {article.year}
            </p>
          )}
          <h4
            className="text-[18px] font-normal leading-snug mb-2"
            style={{
              fontFamily: 'var(--font-playfair), Georgia, serif',
              color: 'var(--deep-brown)',
            }}
          >
            {article.title}
          </h4>
          <p
            className="text-[15px] font-light leading-relaxed mb-3"
            style={{
              fontFamily: 'var(--font-cormorant), Georgia, serif',
              color: 'var(--text-light)',
            }}
          >
            {article.extract}
          </p>
          <a
            href={article.pageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] tracking-widest uppercase"
            style={{
              fontFamily: 'var(--font-jost), sans-serif',
              color: 'var(--terracotta)',
              textDecoration: 'none',
              borderBottom: '1px solid var(--terracotta)',
              paddingBottom: 1,
            }}
          >
            Wikipedia &rarr;
          </a>
        </div>
        {article.thumbnailUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={article.thumbnailUrl}
            alt={article.title}
            width={80}
            height={80}
            style={{ objectFit: 'cover', flexShrink: 0, alignSelf: 'flex-start' }}
          />
        )}
      </div>
    )
  }

  return (
    <div
      className="p-4"
      style={{ background: 'white', border: '1px solid var(--sand)' }}
    >
      {article.year !== undefined && (
        <p
          className="text-[10px] uppercase tracking-widest mb-1"
          style={{
            fontFamily: 'var(--font-jost), sans-serif',
            color: 'var(--terracotta)',
            fontVariant: 'small-caps',
          }}
        >
          {article.year}
        </p>
      )}
      <h4
        className="text-[15px] font-normal leading-snug mb-1"
        style={{
          fontFamily: 'var(--font-playfair), Georgia, serif',
          color: 'var(--deep-brown)',
        }}
      >
        {article.title}
      </h4>
      <p
        className="text-[13px] font-light leading-relaxed mb-2 line-clamp-3"
        style={{
          fontFamily: 'var(--font-cormorant), Georgia, serif',
          color: 'var(--text-light)',
        }}
      >
        {article.extract}
      </p>
      <a
        href={article.pageUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[10px] tracking-widest uppercase"
        style={{
          fontFamily: 'var(--font-jost), sans-serif',
          color: 'var(--terracotta)',
          textDecoration: 'none',
          borderBottom: '1px solid var(--terracotta)',
          paddingBottom: 1,
        }}
      >
        Wikipedia &rarr;
      </a>
    </div>
  )
}

function CategorySection({ category }: { category: WikiCategory }) {
  const [featured, ...rest] = category.articles
  return (
    <div className="mb-10">
      <div className="flex items-center gap-3 mb-4">
        <span
          className="text-[10px] tracking-[0.28em] uppercase"
          style={{
            fontFamily: 'var(--font-jost), sans-serif',
            color: 'var(--terracotta)',
          }}
        >
          {category.title}
        </span>
        <div style={{ flex: 1, height: 1, background: 'var(--sand)' }} />
      </div>
      {featured && <ArticleCard article={featured} featured />}
      {rest.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-[3px] mt-[3px]">
          {rest.map((article) => (
            <ArticleCard key={article.pageUrl} article={article} />
          ))}
        </div>
      )}
    </div>
  )
}

// ── Main Page ──────────────────────────────────────────────────────────────

export default function WikiBirthdayPage() {
  const today = new Date()
  const [month, setMonth] = useState<number>(today.getMonth() + 1)
  const [day, setDay] = useState<number>(today.getDate())
  const [year, setYear] = useState<string>('')
  const [name, setName] = useState('')

  const [phase, setPhase] = useState<Phase>('idle')
  const [categories, setCategories] = useState<WikiCategory[]>([])
  const [msgIdx, setMsgIdx] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const [wish, setWish] = useState('')
  const [fromName, setFromName] = useState('')
  const [photos, setPhotos] = useState<PhotoFile[]>([])
  const [generating, setGenerating] = useState(false)
  const [tone, setTone] = useState<ToneKey | null>(null)

  const msgIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Cycle loading messages
  useEffect(() => {
    if (phase === 'loading') {
      setMsgIdx(0)
      msgIntervalRef.current = setInterval(() => {
        setMsgIdx((i) => i + 1)
      }, 1200)
    } else {
      if (msgIntervalRef.current) {
        clearInterval(msgIntervalRef.current)
        msgIntervalRef.current = null
      }
    }
    return () => {
      if (msgIntervalRef.current) clearInterval(msgIntervalRef.current)
    }
  }, [phase])

  const maxDays = daysInMonth(month, year ? parseInt(year) : undefined)
  const safeDay = Math.min(day, maxDays)

  const handleCompose = useCallback(async () => {
    if (!month || !safeDay) return
    setPhase('loading')
    setError(null)
    setCategories([])
    try {
      const parsedYear = year ? parseInt(year) : undefined
      const cats = await buildBundle(month, safeDay, parsedYear)
      setCategories(cats)
      setPhase('bundle')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
      setPhase('idle')
    }
  }, [month, safeDay, year])

  const handleTone = useCallback((t: ToneKey) => {
    setTone(t)
    const parsedYear = year ? parseInt(year) : undefined
    setWish(TONE_TEMPLATES[t](month, safeDay, name || undefined))
  }, [month, safeDay, year, name])

  const handlePhotoUpload = useCallback(async (files: FileList | null) => {
    if (!files) return
    const remaining = 2 - photos.length
    const toAdd = Array.from(files).slice(0, remaining)
    const newPhotos: PhotoFile[] = []
    for (const file of toAdd) {
      const previewUrl = URL.createObjectURL(file)
      const dataUrl = await fileToDataUrl(file)
      newPhotos.push({ previewUrl, dataUrl })
    }
    setPhotos((prev) => [...prev, ...newPhotos])
  }, [photos.length])

  const removePhoto = useCallback((idx: number) => {
    setPhotos((prev) => {
      const next = [...prev]
      URL.revokeObjectURL(next[idx].previewUrl)
      next.splice(idx, 1)
      return next
    })
  }, [])

  const handleGeneratePDF = useCallback(async () => {
    setGenerating(true)
    try {
      const parsedYear = year ? parseInt(year) : undefined
      const blob = await generatePDF(
        { month, day: safeDay, year: parsedYear, name: name || undefined },
        categories,
        wish,
        fromName,
        photos,
      )
      await shareOrDownload(blob, name || undefined, month, safeDay)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF generation failed')
    } finally {
      setGenerating(false)
    }
  }, [month, safeDay, year, name, categories, wish, fromName, photos])

  const inputStyle: React.CSSProperties = {
    fontFamily: 'var(--font-cormorant), Georgia, serif',
    fontSize: 17,
    background: 'var(--cream)',
    border: '1px solid var(--sand)',
    color: 'var(--deep-brown)',
    outline: 'none',
    padding: '10px 14px',
    width: '100%',
  }

  const selectStyle: React.CSSProperties = {
    ...inputStyle,
    cursor: 'pointer',
    appearance: 'none' as const,
    WebkitAppearance: 'none' as const,
  }

  return (
    <>
      <div className="max-w-wide mx-auto px-5 md:px-10 py-20">

        {/* ── Header ─────────────────────────────────────────────── */}
        <div className="mb-14">
          <p
            className="text-[10px] tracking-[0.3em] uppercase mb-4"
            style={{ fontFamily: 'var(--font-jost), sans-serif', color: 'var(--terracotta)' }}
          >
            Tools / WikiBirthday
          </p>
          <h1
            className="text-[clamp(32px,4vw,56px)] font-normal leading-tight mb-5"
            style={{ fontFamily: 'var(--font-playfair), Georgia, serif', color: 'var(--deep-brown)' }}
          >
            WikiBirthday
          </h1>
          <p
            className="text-[19px] font-light leading-[1.85] max-w-[600px]"
            style={{ fontFamily: 'var(--font-cormorant), Georgia, serif', color: 'var(--text-light)' }}
          >
            Turn any birthday into a curated bundle of Wikipedia articles. Explore the famous people, world events, and remarkable moments that share that date. Add a wish, upload photos, and generate a shareable PDF.
          </p>
        </div>

        {/* ── Date Picker ────────────────────────────────────────── */}
        <div
          className="p-8 mb-10"
          style={{ background: 'var(--cream)', border: '1px solid var(--sand)' }}
        >
          <p
            className="text-[10px] tracking-[0.28em] uppercase mb-6"
            style={{ fontFamily: 'var(--font-jost), sans-serif', color: 'var(--terracotta)' }}
          >
            Enter a date
          </p>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            {/* Month */}
            <div className="flex flex-col gap-1">
              <label
                className="text-[10px] tracking-widest uppercase"
                style={{ fontFamily: 'var(--font-jost), sans-serif', color: 'var(--text-light)' }}
              >
                Month
              </label>
              <div style={{ position: 'relative' }}>
                <select
                  value={month}
                  onChange={(e) => setMonth(parseInt(e.target.value))}
                  style={selectStyle}
                >
                  {MONTHS_FULL.map((m, i) => (
                    <option key={m} value={i + 1}>{m}</option>
                  ))}
                </select>
                <span style={{
                  position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)',
                  pointerEvents: 'none', color: 'var(--text-light)', fontSize: 12,
                }}>
                  &#9660;
                </span>
              </div>
            </div>

            {/* Day */}
            <div className="flex flex-col gap-1">
              <label
                className="text-[10px] tracking-widest uppercase"
                style={{ fontFamily: 'var(--font-jost), sans-serif', color: 'var(--text-light)' }}
              >
                Day
              </label>
              <div style={{ position: 'relative' }}>
                <select
                  value={safeDay}
                  onChange={(e) => setDay(parseInt(e.target.value))}
                  style={selectStyle}
                >
                  {Array.from({ length: maxDays }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
                <span style={{
                  position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)',
                  pointerEvents: 'none', color: 'var(--text-light)', fontSize: 12,
                }}>
                  &#9660;
                </span>
              </div>
            </div>

            {/* Year (optional) */}
            <div className="flex flex-col gap-1">
              <label
                className="text-[10px] tracking-widest uppercase"
                style={{ fontFamily: 'var(--font-jost), sans-serif', color: 'var(--text-light)' }}
              >
                Year <span style={{ textTransform: 'none', fontVariant: 'normal' }}>(optional)</span>
              </label>
              <input
                type="number"
                placeholder="e.g. 1990"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                min={1}
                max={new Date().getFullYear()}
                style={inputStyle}
              />
            </div>

            {/* Name (optional) */}
            <div className="flex flex-col gap-1">
              <label
                className="text-[10px] tracking-widest uppercase"
                style={{ fontFamily: 'var(--font-jost), sans-serif', color: 'var(--text-light)' }}
              >
                Name <span style={{ textTransform: 'none', fontVariant: 'normal' }}>(optional)</span>
              </label>
              <input
                type="text"
                placeholder="e.g. Layla"
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={inputStyle}
              />
            </div>
          </div>

          <DayOfWeekBadge month={month} day={safeDay} year={year ? parseInt(year) : undefined} />

          <div className="mt-6 flex justify-center">
            <button
              onClick={handleCompose}
              disabled={!month || !safeDay || phase === 'loading'}
              style={{
                fontFamily: 'var(--font-jost), sans-serif',
                fontSize: 11,
                letterSpacing: '0.25em',
                textTransform: 'uppercase',
                background: month && safeDay ? 'var(--deep-brown)' : 'var(--sand)',
                color: month && safeDay ? 'var(--cream)' : 'var(--text-light)',
                border: 'none',
                padding: '14px 32px',
                cursor: month && safeDay ? 'pointer' : 'not-allowed',
                transition: 'background 0.2s',
              }}
            >
              {phase === 'loading' ? 'Composing\u2026' : 'Compose Their Story \u2192'}
            </button>
          </div>
        </div>

        {/* ── Error ──────────────────────────────────────────────── */}
        {error && (
          <div
            className="p-5 mb-8"
            style={{ background: '#FEF2EE', border: '1px solid var(--terracotta)' }}
          >
            <p
              className="text-[15px]"
              style={{ fontFamily: 'var(--font-cormorant), Georgia, serif', color: 'var(--terracotta)' }}
            >
              {error}
            </p>
          </div>
        )}

        {/* ── Loading ────────────────────────────────────────────── */}
        {phase === 'loading' && <LoadingState msgIdx={msgIdx} />}

        {/* ── Bundle ─────────────────────────────────────────────── */}
        {phase === 'bundle' && categories.length > 0 && (
          <div>
            {/* Date summary header */}
            <div className="mb-10 text-center">
              <p
                className="text-[clamp(22px,3vw,36px)] font-normal"
                style={{ fontFamily: 'var(--font-playfair), Georgia, serif', color: 'var(--deep-brown)' }}
              >
                {MONTHS_FULL[month - 1]} {ordinal(safeDay)}{year ? `, ${year}` : ''}
              </p>
              {name && (
                <p
                  className="text-[14px] italic mt-1"
                  style={{ fontFamily: 'var(--font-cormorant), Georgia, serif', color: 'var(--text-light)' }}
                >
                  A birthday edition for {name}
                </p>
              )}
              <div style={{ height: 1, background: 'var(--sand)', margin: '16px auto', maxWidth: 300 }} />
            </div>

            {/* Categories */}
            {categories.map((cat) => (
              <CategorySection key={cat.key} category={cat} />
            ))}

            {/* ── Personalise Panel ────────────────────────────── */}
            <div
              className="mt-14"
              style={{ border: '1px solid var(--sand)' }}
            >
              {/* Dark header strip */}
              <div
                className="px-8 py-5"
                style={{ background: 'var(--deep-brown)' }}
              >
                <p
                  className="text-[10px] tracking-[0.3em] uppercase"
                  style={{ fontFamily: 'var(--font-jost), sans-serif', color: 'var(--sand)' }}
                >
                  Make it personal
                </p>
                <h2
                  className="text-[22px] font-normal mt-1"
                  style={{ fontFamily: 'var(--font-playfair), Georgia, serif', color: 'var(--cream)' }}
                >
                  Your Birthday Wish
                </h2>
              </div>

              <div className="p-8" style={{ background: 'var(--warm-white)' }}>
                {/* Tone pills */}
                <div className="flex flex-wrap gap-2 mb-5">
                  {(['Heartfelt', 'Witty', 'Poetic', 'Grand'] as ToneKey[]).map((t) => (
                    <button
                      key={t}
                      onClick={() => handleTone(t)}
                      style={{
                        fontFamily: 'var(--font-jost), sans-serif',
                        fontSize: 10,
                        letterSpacing: '0.2em',
                        textTransform: 'uppercase',
                        padding: '6px 16px',
                        background: tone === t ? 'var(--terracotta)' : 'transparent',
                        color: tone === t ? 'white' : 'var(--text-light)',
                        border: tone === t ? '1px solid var(--terracotta)' : '1px solid var(--sand)',
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                      }}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                {/* Wish textarea */}
                <div className="mb-4">
                  <textarea
                    value={wish}
                    onChange={(e) => setWish(e.target.value.slice(0, 500))}
                    placeholder="Write a birthday wish, or choose a tone above to get started\u2026"
                    rows={5}
                    style={{
                      ...inputStyle,
                      resize: 'vertical',
                      fontStyle: wish ? 'italic' : 'normal',
                    }}
                  />
                  <p
                    className="text-right text-[11px] mt-1"
                    style={{ fontFamily: 'var(--font-jost), sans-serif', color: 'var(--text-light)' }}
                  >
                    {wish.length} / 500
                  </p>
                </div>

                {/* From name */}
                <div className="mb-8">
                  <label
                    className="block text-[10px] tracking-widest uppercase mb-1"
                    style={{ fontFamily: 'var(--font-jost), sans-serif', color: 'var(--text-light)' }}
                  >
                    From (your name, optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Azmath"
                    value={fromName}
                    onChange={(e) => setFromName(e.target.value)}
                    style={{ ...inputStyle, maxWidth: 320 }}
                  />
                </div>

                {/* Photos section */}
                <div
                  className="pt-6 mb-8"
                  style={{ borderTop: '1px solid var(--sand)' }}
                >
                  <p
                    className="text-[10px] tracking-[0.28em] uppercase mb-4"
                    style={{ fontFamily: 'var(--font-jost), sans-serif', color: 'var(--terracotta)' }}
                  >
                    Photos (up to 2)
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => handlePhotoUpload(e.target.files)}
                    style={{ display: 'none' }}
                  />
                  {photos.length < 2 && (
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      style={{
                        fontFamily: 'var(--font-jost), sans-serif',
                        fontSize: 10,
                        letterSpacing: '0.2em',
                        textTransform: 'uppercase',
                        padding: '10px 22px',
                        background: 'transparent',
                        color: 'var(--text-light)',
                        border: '1px solid var(--sand)',
                        cursor: 'pointer',
                        marginBottom: 12,
                      }}
                    >
                      + Add Photo
                    </button>
                  )}
                  {photos.length > 0 && (
                    <div className="flex gap-4 flex-wrap mt-2">
                      {photos.map((p, i) => (
                        <div key={i} style={{ position: 'relative' }}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={p.previewUrl}
                            alt={`Photo ${i + 1}`}
                            width={100}
                            height={80}
                            style={{ objectFit: 'cover', display: 'block' }}
                          />
                          <button
                            onClick={() => removePhoto(i)}
                            style={{
                              position: 'absolute', top: 4, right: 4,
                              background: 'rgba(26,23,20,0.7)',
                              color: 'white',
                              border: 'none',
                              borderRadius: '50%',
                              width: 20, height: 20,
                              cursor: 'pointer',
                              fontSize: 11,
                              lineHeight: '20px',
                              textAlign: 'center',
                              padding: 0,
                            }}
                          >
                            &times;
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Wish card preview */}
                {wish.trim() && (
                  <div
                    className="mb-8 p-6"
                    style={{ background: '#1A1714' }}
                  >
                    {fromName && (
                      <p
                        className="text-[9px] tracking-[0.3em] uppercase mb-3"
                        style={{
                          fontFamily: 'var(--font-jost), sans-serif',
                          color: 'rgb(184, 149, 74)',
                        }}
                      >
                        From {fromName}
                      </p>
                    )}
                    <p
                      className="text-[17px] italic leading-relaxed mb-4"
                      style={{
                        fontFamily: 'var(--font-playfair), Georgia, serif',
                        color: 'var(--cream)',
                      }}
                    >
                      {wish}
                    </p>
                    {photos.length > 0 && (
                      <div className="flex gap-3 flex-wrap mt-4">
                        {photos.map((p, i) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            key={i}
                            src={p.previewUrl}
                            alt={`Preview ${i + 1}`}
                            width={100}
                            height={80}
                            style={{
                              objectFit: 'cover',
                              filter: 'sepia(0.8)',
                              display: 'block',
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Generate PDF button */}
                <button
                  onClick={handleGeneratePDF}
                  disabled={generating}
                  style={{
                    fontFamily: 'var(--font-jost), sans-serif',
                    fontSize: 11,
                    letterSpacing: '0.25em',
                    textTransform: 'uppercase',
                    background: generating ? 'var(--sand)' : 'var(--deep-brown)',
                    color: generating ? 'var(--text-light)' : 'var(--cream)',
                    border: 'none',
                    padding: '15px 36px',
                    cursor: generating ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    transition: 'background 0.2s',
                  }}
                >
                  {generating && (
                    <span
                      style={{
                        display: 'inline-block',
                        width: 14, height: 14,
                        border: '2px solid var(--sand)',
                        borderTopColor: 'var(--cream)',
                        borderRadius: '50%',
                        animation: 'spin 0.7s linear infinite',
                      }}
                    />
                  )}
                  {generating ? 'Generating\u2026' : 'Create & Share PDF'}
                </button>
                <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
              </div>
            </div>
          </div>
        )}

        {phase === 'bundle' && categories.length === 0 && (
          <div className="text-center py-16">
            <p
              className="text-[18px] italic"
              style={{ fontFamily: 'var(--font-cormorant), Georgia, serif', color: 'var(--text-light)' }}
            >
              No articles found for this date. Try a different month and day.
            </p>
          </div>
        )}
      </div>

      <Footer />
    </>
  )
}
