package com.gogrameen.app.catalogue

import com.gogrameen.app.Lang
import com.gogrameen.app.l
import java.util.GregorianCalendar
import java.util.TimeZone

/* "Harvested 3 hours ago" — the one line that says why this app exists.
 *
 * It is also the easiest line in the app to turn into a lie, so there are two
 * rules, and both are deliberate:
 *
 *  1. ONLY from `harvest_date`, the timestamp the farmer actually entered.
 *     Never from `created_at`. The listing is often typed up days after the
 *     crop came in, and "3 hours ago" taken from the wrong column is a
 *     freshness claim nobody checked.
 *
 *  2. Nothing older than a week gets a badge at all. Live listings on the real
 *     site carry harvest dates a month back, and "harvested 34 days ago" on a
 *     card is worse than silence — it is an advertisement against the produce.
 *
 * Most listings have no harvest date at all (3 of 13 on the live site today).
 * Those get no badge, not an empty one. */

enum class Freshness(val hoursAgo: Long) {
    JustNow(0),
    Hours(1),
    Today(2),
    Yesterday(24),
    Days(48),
    ;

    companion object {
        /** Past this, produce is not "fresh" in any sense worth printing. */
        const val MAX_DAYS = 7
    }
}

data class HarvestAge(val freshness: Freshness, val hours: Long, val days: Long)

/**
 * How long ago this was harvested, or null when there is nothing honest to say.
 *
 * @param nowMillis injected so the tests do not depend on the day they run.
 */
fun Listing.harvestAge(nowMillis: Long): HarvestAge? {
    val at = parseIsoMillis(harvestDate) ?: return null
    val elapsed = nowMillis - at
    // A harvest date in the future is a typo in the farmer's form, not news.
    if (elapsed < 0) return null

    val hours = elapsed / 3_600_000
    val days = elapsed / 86_400_000
    if (days >= Freshness.MAX_DAYS) return null

    val freshness = when {
        hours < 1 -> Freshness.JustNow
        hours < 12 -> Freshness.Hours
        days < 1 -> Freshness.Today
        days < 2 -> Freshness.Yesterday
        else -> Freshness.Days
    }
    return HarvestAge(freshness, hours, days)
}

/** The badge's words. Short — it sits on top of a photo. */
fun HarvestAge.label(lang: Lang): String = when (freshness) {
    Freshness.JustNow -> lang.l("Just harvested", "ఇప్పుడే కోత")
    Freshness.Hours -> lang.l("$hours hrs ago", "$hours గం. క్రితం")
    Freshness.Today -> lang.l("Harvested today", "నేటి కోత")
    Freshness.Yesterday -> lang.l("Yesterday", "నిన్నటి కోత")
    Freshness.Days -> lang.l("$days days ago", "$days రోజుల క్రితం")
}

/* ISO-8601 as Supabase sends it: 2026-09-01T13:06:00+00:00, sometimes with
 * fractional seconds, sometimes with Z.
 *
 * Hand-parsed because java.time needs API 26 and this app runs from 24, and
 * because SimpleDateFormat is neither thread-safe nor forgiving about the
 * colon in "+00:00". Anything unexpected returns null — a badge that fails to
 * appear is a far better outcome than a crash in a grid. */
internal fun parseIsoMillis(text: String?): Long? {
    val value = text?.trim()?.takeIf { it.isNotEmpty() } ?: return null
    val match = ISO.matchEntire(value) ?: return null
    val (y, mo, d, h, mi, s, zone) = match.destructured

    val calendar = GregorianCalendar(TimeZone.getTimeZone("UTC")).apply {
        isLenient = false
        clear()
        set(y.toInt(), mo.toInt() - 1, d.toInt(), h.toInt(), mi.toInt(), s.toInt())
    }
    val utc = try {
        calendar.timeInMillis
    } catch (e: IllegalArgumentException) {
        // 2026-02-31, and other dates that do not exist.
        return null
    }

    return utc - offsetMillis(zone)
}

/* "+05:30" is 5.5 hours AHEAD of UTC, so the instant is that much EARLIER. */
private fun offsetMillis(zone: String): Long {
    if (zone.isEmpty() || zone == "Z" || zone == "z") return 0
    val sign = if (zone.startsWith("-")) -1 else 1
    val digits = zone.drop(1).filter { it.isDigit() }
    if (digits.length < 4) return 0
    val hours = digits.substring(0, 2).toLong()
    val minutes = digits.substring(2, 4).toLong()
    return sign * (hours * 3_600_000 + minutes * 60_000)
}

private val ISO = Regex(
    """(\d{4})-(\d{2})-(\d{2})[Tt ](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|z|[+-]\d{2}:?\d{2})?""",
)
