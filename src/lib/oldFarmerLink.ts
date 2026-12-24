import { createHash } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/* Old farmer links keep working. The database remembers every link a farmer had
 * (table farmer_old_links, filled by a trigger — scripts/farmer-links-migration.sql),
 * as a hash only, because the old ones contain phone numbers. Server only. */

export const oldLinkHash = (slug: string): string => createHash('sha256').update(slug, 'utf8').digest('hex')

/** The farmer who used to have this link, or null (also before the migration has run). */
export async function oldLinkOwner(supabase: SupabaseClient, slug: string): Promise<string | null> {
  const { data, error } = await supabase.from('farmer_old_links').select('farmer_id').eq('link_hash', oldLinkHash(slug)).maybeSingle()
  return error ? null : ((data as { farmer_id?: string } | null)?.farmer_id ?? null)
}

/** Today's link for an old one, or null when it was never a farmer's or their page is closed. */
export async function currentSlugFor(oldSlug: string): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  const supabase = createClient(url, key, { auth: { persistSession: false } })
  const id = await oldLinkOwner(supabase, oldSlug)
  if (!id) return null
  const { data } = await supabase.from('farmers').select('slug').eq('id', id).eq('active', true).maybeSingle()
  const slug = (data as { slug?: string | null } | null)?.slug
  return slug && slug !== oldSlug ? slug : null
}
