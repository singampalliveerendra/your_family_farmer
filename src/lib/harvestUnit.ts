import type { SupabaseClient } from '@supabase/supabase-js'

// A harvest keeps its own copy of the unit, taken when it was logged, and the
// buyer's home card and harvest page read that copy first. So a farmer who
// picked "piece" by mistake and fixed the produce to "kg" still showed
// "₹80/piece · 10 piece left" to buyers (2026-12-19). After a unit change, every
// harvest of that produce takes the new unit. The numbers stay as typed: the
// farmer meant 10 kg, not 10 pieces. Orders keep their own unit, so past
// orders read as they were placed.
export async function syncHarvestUnit(
  supabase: SupabaseClient,
  listingId: string,
  unit: unknown,
): Promise<void> {
  if (typeof unit !== 'string' || !unit.trim()) return
  // Best-effort, like the other harvest sync: the produce itself is already
  // saved, so nothing here may fail the farmer's save.
  try {
    const { error } = await supabase
      .from('harvests')
      .update({ unit: unit.trim() })
      .eq('produce_listing_id', listingId)
      .neq('unit', unit.trim())
    if (error) console.error('[YFF harvest unit sync] failed:', error.message)
  } catch (e) {
    console.error('[YFF harvest unit sync] failed:', (e as Error).message)
  }
}
