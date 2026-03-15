import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  const path = new URL(request.url).searchParams.get('path')
  if (!path) return NextResponse.json({ error: 'No path' }, { status: 400 })

  const url = `https://en.wikipedia.org/api/rest_v1/${path}`
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'WikiBirthday/1.0 (azoodle.com; contact@azoodle.com)' },
      next: { revalidate: 3600 },
    })
    if (!res.ok) return NextResponse.json({ error: `Wikipedia ${res.status}` }, { status: res.status })
    const data = await res.json()
    return NextResponse.json(data)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 502 })
  }
}
