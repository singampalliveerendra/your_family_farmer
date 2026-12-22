import type { CartItem } from '@/components/consumer/Cart'
import { cartCargoFields } from '@/lib/courierOptions'
import { cartPackFields, type PackListing } from '@/lib/packPricing'
import { normalizePickupSchedule } from '@/lib/pickup-slots'

/* The cart line for one tap on the buyer home — the product cards AND the photo
 * slider's + build it here (2026-12-22). The slider used to build its own and
 * left out the cargo services, the transport charge and the local minimum, so
 * the same product checked out differently depending on where it was tapped. */

type FeedListing = PackListing & Parameters<typeof cartCargoFields>[0] & {
  id: string
  name: string
  variety?: string
  emoji?: string
  unit?: string
  shelf_life_days?: number | null
  sale_step?: number | null
  price_tier_1_price?: number
  price_tier_1_qty?: number
  price_tier_2_price?: number
  price_tier_2_qty?: number
  price_tier_3_price?: number
}

type FeedFarmer = {
  id: string
  name: string
  village: string
  slug: string
  pickup_locations?: string[] | null
  pickup_slots?: unknown
}

type FeedHarvest = { id: string; harvested_at: string; shelf_life_days: number | null; unit?: string | null }

/** Beyond the farmer's local radius: sent by courier for this charge. */
export type FeedTransport = { charge: number; state: 'AP' | 'TG' } | null

export function feedCartLine({ item, farmer, harvest, stockQty, transport, preorder }: {
  item: FeedListing
  farmer: FeedFarmer
  /** The pick this line is for; absent for produce with no logged pick. */
  harvest?: FeedHarvest | null
  /** Stock just read from the database. null = the farmer does not track it. */
  stockQty: number | null
  transport?: FeedTransport
  /** Set when the buyer agreed to wait for the next harvest. */
  preorder?: { expectedDate?: string | null } | null
}): Omit<CartItem, 'qty'> {
  return {
    listingId: item.id,
    // Harvest card → tie the cart line to this harvest (own date/shelf/stock),
    // so two harvests of the same produce are separate lines.
    // The cart keeps keying the line by this harvest, so one pick stays one
    // line. A pre-order just does not inherit its freshness — it will be
    // filled from the NEXT pick, so this one's harvest time and shelf life
    // would be a lie. The order's harvest link is dropped server-side.
    ...(harvest
      ? {
          harvestId: harvest.id,
          ...(preorder ? {} : {
            harvestedAt: harvest.harvested_at,
            shelfLifeDays: harvest.shelf_life_days ?? item.shelf_life_days ?? undefined,
          }),
        }
      : {}),
    name: item.name,
    variety: item.variety,
    emoji: item.emoji,
    unit: harvest?.unit || item.unit || 'kg',
    // undefined, not 0, on a pre-order: snapToStep caps a line at stockQty,
    // so a zero would clamp it to nothing the moment it was added.
    stockQty: preorder ? undefined : (stockQty ?? undefined),
    preorder: preorder ? true : undefined,
    preorderExpectedDate: preorder?.expectedDate ?? undefined,
    saleStep: item.sale_step ?? undefined,
    pricePerKg: item.price_tier_1_price,
    // Sold in packs (2026-11-10): pack size/price/tiers, and the step = one pack.
    ...cartPackFields(item),
    // Cargo produce: its ToPay services, for the checkout's pick (2026-11-10).
    ...cartCargoFields(item),
    priceTier1Qty: item.price_tier_1_qty,
    priceTier1Price: item.price_tier_1_price,
    priceTier2Qty: item.price_tier_2_qty,
    priceTier2Price: item.price_tier_2_price,
    priceTier3Price: item.price_tier_3_price,
    farmerId: farmer.id,
    farmerName: farmer.name,
    farmerPhone: '',
    farmerVillage: farmer.village,
    farmerSlug: farmer.slug,
    farmerPickupLocations: farmer.pickup_locations ?? [],
    farmerPickupSlots: normalizePickupSchedule(farmer.pickup_slots, farmer.pickup_locations ?? []),
    // Transportable from further away: the cart sends it by courier with this charge.
    ...(transport ? { transportCharge: transport.charge, transportState: transport.state } : {}),
  }
}
