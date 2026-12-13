import { createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import { appMajorUpdateServiceClient } from '@/lib/app-major-update'
import release from '../../../../../../../packages/domain/src/generated/shop-catalog-release.json'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

const reply = (body, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'no-store' },
})

export async function GET(request) {
  const key = request.nextUrl.searchParams.get('release')
  if (!key || !/^[a-f0-9]{64}$/.test(key)) return reply({ error: 'invalid_release' }, 400)
  const expected = release.clients[key]
  if (!expected) return reply({ error: 'unknown_release' }, 404)

  try {
    const db = appMajorUpdateServiceClient()
    const actual = []
    const pageSize = 500
    // Read one extra row to detect excess registrations, even above PostgREST's row cap.
    for (let start = 0; start <= expected.length; start += pageSize) {
      const end = Math.min(start + pageSize - 1, expected.length)
      const { data, error } = await db.from('burrow_shop_release_support')
        .select('product_id').eq('release', key).order('product_id').range(start, end)
      if (error) throw error
      actual.push(...data.map(row => row.product_id))
      if (data.length < pageSize) break
    }
    const ids = JSON.stringify([...expected].sort())
    if (JSON.stringify(actual.sort()) !== ids) {
      return reply({ error: 'registration_mismatch' }, 409)
    }
    return reply({ release: key, digest: createHash('sha256').update(ids).digest('hex'), products: expected.length })
  } catch {
    return reply({ error: 'verification_unavailable' }, 503)
  }
}
