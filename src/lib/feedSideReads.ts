/* The public feed (/api/produce) needs three things besides the listings: the
 * sellers (public columns, plus selling_until), each farm's rough area, and
 * each produce's purchase count. All three need only ids that are known the
 * moment the listings arrive, so they go out together.
 *
 * They used to go one after another: listings → sellers → areas → counts,
 * four round trips on every feed cache miss. Now: listings → (all three). */

export type FeedSideReaders<S, A, C> = {
  sellers: (farmerIds: string[]) => Promise<S>
  areas: (farmerIds: string[]) => Promise<A>
  counts: (listingIds: string[]) => Promise<C>
}

export async function feedSideReads<S, A, C>(
  produce: Array<{ id: unknown; farmer_id: unknown }>,
  read: FeedSideReaders<S, A, C>,
): Promise<{ sellers: S; areas: A; counts: C }> {
  const farmerIds = [...new Set(produce.map((p) => p.farmer_id as string).filter(Boolean))]
  // Counts for every listing, including any whose seller turns out to be
  // hidden: a few unused numbers cost less than waiting for the sellers first.
  const listingIds = produce.map((p) => p.id as string).filter(Boolean)
  const [sellers, areas, counts] = await Promise.all([
    read.sellers(farmerIds),
    read.areas(farmerIds),
    read.counts(listingIds),
  ])
  return { sellers, areas, counts }
}
