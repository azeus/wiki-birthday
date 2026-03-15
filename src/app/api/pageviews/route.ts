import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  const title = new URL(request.url).searchParams.get('title')
  if (!title) return NextResponse.json({ views: 0 })

  // Last full month
  const now = new Date()
  const end = new Date(now.getFullYear(), now.getMonth(), 1)
  const start = new Date(end.getFullYear(), end.getMonth() - 1, 1)
  const fmt = (d: Date) =>
    `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}01`

  const encoded = encodeURIComponent(title.replace(/ /g, '_'))
  const url =
    `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article` +
    `/en.wikipedia/all-access/all-agents/${encoded}/monthly/${fmt(start)}/${fmt(end)}`

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'WikiTrump/1.0 (azoodle.com; contact@azoodle.com)' },
      next: { revalidate: 3600 },
    })
    if (!res.ok) return NextResponse.json({ views: 0 })
    const data = await res.json()
    const views: number = (data.items ?? []).reduce(
      (sum: number, item: { views?: number }) => sum + (item.views ?? 0),
      0,
    )
    return NextResponse.json({ views })
  } catch {
    return NextResponse.json({ views: 0 })
  }
}
