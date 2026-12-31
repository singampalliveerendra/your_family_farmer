import type { SupabaseClient } from '@supabase/supabase-js'

/* The server half of the Terms of use: keep the date an account accepted them.
 * Best effort: a failure (or a database without the column yet) must never stop
 * a sign-up or a review. */

export async function recordTerms(supabase: SupabaseClient, table: 'consumers_auth' | 'farmers', id: string): Promise<boolean> {
  try {
    // The first date stays.
    const { error } = await supabase.from(table)
      .update({ terms_accepted_at: new Date().toISOString() }).eq('id', id).is('terms_accepted_at', null)
    if (error) console.error(`[YFF terms] ${table}:`, error.message)
    return !error
  } catch {
    return false
  }
}

/** May this buyer post a review? Yes when they accept now or did before. */
export async function buyerAccepted(supabase: SupabaseClient, consumerId: string, acceptsNow: boolean): Promise<boolean> {
  if (acceptsNow) { await recordTerms(supabase, 'consumers_auth', consumerId); return true }
  const { data, error } = await supabase.from('consumers_auth').select('terms_accepted_at').eq('id', consumerId).maybeSingle()
  if (error) return true
  return !!(data as { terms_accepted_at?: string | null } | null)?.terms_accepted_at
}
