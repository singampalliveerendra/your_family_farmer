package com.gogrameen.app.catalogue

import com.gogrameen.app.Lang
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/* The freshness badge: the one line in the app that makes a claim about food.
 *
 * Every test here is really the same question — could this badge ever say
 * something that is not true? A wrong "harvested today" on month-old produce
 * is not a cosmetic bug; it is the promise the whole product is sold on. */
class FreshnessTest {

    /* 2026-10-05 09:00:00 UTC, fixed so these tests read the same in a year. */
    private val now = 1791190800000L
    private val hour = 3_600_000L
    private val day = 24 * hour

    private fun at(millis: Long) = Listing(id = "a", harvestDate = isoUtc(millis))

    /* The shape Supabase sends: 2026-10-05T09:00:00+00:00 */
    private fun isoUtc(millis: Long): String {
        val c = java.util.GregorianCalendar(java.util.TimeZone.getTimeZone("UTC"))
        c.timeInMillis = millis
        return "%04d-%02d-%02dT%02d:%02d:%02d+00:00".format(
            c.get(java.util.Calendar.YEAR), c.get(java.util.Calendar.MONTH) + 1,
            c.get(java.util.Calendar.DAY_OF_MONTH), c.get(java.util.Calendar.HOUR_OF_DAY),
            c.get(java.util.Calendar.MINUTE), c.get(java.util.Calendar.SECOND),
        )
    }

    // ── what it says ───────────────────────────────────────────────────────

    @Test
    fun `minutes ago reads as just harvested`() {
        assertEquals("Just harvested", at(now - 20 * 60_000).harvestAge(now)!!.label(Lang.EN))
    }

    @Test
    fun `hours ago counts the hours`() {
        assertEquals("3 hrs ago", at(now - 3 * hour).harvestAge(now)!!.label(Lang.EN))
        assertEquals("3 గం. క్రితం", at(now - 3 * hour).harvestAge(now)!!.label(Lang.TE))
    }

    @Test
    fun `the same day, but many hours back, is today rather than a count`() {
        // "18 hrs ago" invites arithmetic. "Harvested today" is what a buyer
        // actually wants to know.
        assertEquals("Harvested today", at(now - 18 * hour).harvestAge(now)!!.label(Lang.EN))
    }

    @Test
    fun `yesterday and the days after`() {
        assertEquals("Yesterday", at(now - 30 * hour).harvestAge(now)!!.label(Lang.EN))
        assertEquals("3 days ago", at(now - 3 * day - hour).harvestAge(now)!!.label(Lang.EN))
    }

    // ── when it says nothing at all ────────────────────────────────────────

    @Test
    fun `no harvest date, no badge`() {
        // Most live listings are this: 10 of 13 on the real site carry no
        // harvest date. They get no badge, not an empty one.
        assertNull(Listing(id = "a").harvestAge(now))
        assertNull(Listing(id = "a", harvestDate = "   ").harvestAge(now))
    }

    @Test
    fun `nothing older than a week is called fresh`() {
        // Live listings on the real site carry harvest dates a month back.
        // "Harvested 34 days ago" on a card is an advertisement against the
        // produce; silence is better.
        assertEquals("6 days ago", at(now - 6 * day - hour).harvestAge(now)!!.label(Lang.EN))
        assertNull(at(now - 8 * day).harvestAge(now))
        assertNull(at(now - 34 * day).harvestAge(now))
    }

    @Test
    fun `a date in the future is a typo, not news`() {
        assertNull(at(now + 2 * hour).harvestAge(now))
    }

    @Test
    fun `a date that cannot be read is simply no badge`() {
        // Never a crash in a grid: the badge disappearing is the right failure.
        listOf("yesterday", "2026-13-45T99:99:99Z", "2026-02-31T10:00:00Z", "", "2026-10-05").forEach {
            assertNull("accepted $it", Listing(id = "a", harvestDate = it).harvestAge(now))
        }
    }

    // ── the timestamp parser ───────────────────────────────────────────────

    @Test
    fun `reads the forms the server actually sends`() {
        val expected = 1791190800000L // 2026-10-05T09:00:00Z
        listOf(
            "2026-10-05T09:00:00+00:00",
            "2026-10-05T09:00:00Z",
            "2026-10-05T09:00:00.123456Z",
            "2026-10-05 09:00:00+00:00",
        ).forEach { assertEquals(it, expected, parseIsoMillis(it)) }
    }

    @Test
    fun `an India-time stamp is five and a half hours ahead of UTC`() {
        // +05:30 means the clock is AHEAD, so the instant is EARLIER.
        assertEquals(
            parseIsoMillis("2026-10-05T09:00:00+00:00"),
            parseIsoMillis("2026-10-05T14:30:00+05:30"),
        )
    }

    @Test
    fun `a negative offset works too`() {
        assertEquals(
            parseIsoMillis("2026-10-05T09:00:00Z"),
            parseIsoMillis("2026-10-05T04:00:00-05:00"),
        )
    }

    // ── the stock line ─────────────────────────────────────────────────────

    @Test
    fun `stock is shown only when the farmer tracks it`() {
        // null is NOT zero: it means "not tracked", which is true of 11 of 13
        // live listings. Printing "0 kg left" there marks the catalogue sold out.
        assertNull(Listing(id = "a", unit = "kg").stockLeft(Lang.EN))
        assertNull(Listing(id = "a", unit = "kg", stockQty = 0.0).stockLeft(Lang.EN))
        assertEquals("18 kg left", Listing(id = "a", unit = "kg", stockQty = 18.0).stockLeft(Lang.EN))
        assertEquals("18 కేజీ మిగిలాయి", Listing(id = "a", unit = "kg", stockQty = 18.0).stockLeft(Lang.TE))
    }

    @Test
    fun `stock with no unit still reads`() {
        assertEquals("5 left", Listing(id = "a", stockQty = 5.0).stockLeft(Lang.EN))
    }

    // ── the live line ──────────────────────────────────────────────────────

    @Test
    fun `the live line counts what is on screen`() {
        assertEquals("8 products from 3 farmers", liveLine(8, 3, 0, Lang.EN))
        assertEquals("1 product from 1 farmer", liveLine(1, 1, 0, Lang.EN))
        assertEquals("3 రైతుల నుండి 8 ఉత్పత్తులు", liveLine(8, 3, 0, Lang.TE))
    }

    @Test
    fun `today's harvests are added only when there are any`() {
        // "0 harvested today" reads as bad news about the farmers, when it is
        // really a gap in the form they filled in.
        assertEquals("8 products from 3 farmers · 2 harvested today", liveLine(8, 3, 2, Lang.EN))
        assertEquals("8 products from 3 farmers", liveLine(8, 3, 0, Lang.EN))
    }
}
