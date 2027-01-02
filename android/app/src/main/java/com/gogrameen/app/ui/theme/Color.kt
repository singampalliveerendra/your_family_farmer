package com.gogrameen.app.ui.theme

import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color

/* The palette, in two versions.
 *
 * The web landing page is dark-only, so the dark values below are the ones
 * lifted from it and the Tailwind shade names are kept to make a later change
 * easy to carry across. Light is new: the app opens on a phone in daylight far
 * more often than a marketing page gets opened at night, so light is the
 * default here even though the site has no light mode.
 *
 * Screens never name a raw colour. They read semantic roles off GgTheme.colors,
 * which is what lets one toggle repaint the whole app — a screen that reached
 * for GgLime300 directly would stay lime on a white background. */

// Raw brand values, shared by both schemes.
val GgInk = Color(0xFF04140B)
val GgLime300 = Color(0xFFBEF264)
val GgLime200 = Color(0xFFD9F99D)
val GgLime100 = Color(0xFFECFCCB)
val GgGreen500 = Color(0xFF22C55E)
val GgGreen700 = Color(0xFF15803D)
/* The deep forest green the client's design fills its buttons with. Dark
   enough to carry white text at better than 10:1, which green-700 does not. */
val GgGreen900 = Color(0xFF14532D)

@Immutable
data class GgColors(
    val background: Color,
    val surface: Color,
    val border: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    /** The headline's third line, and the arrow on a role card. */
    val accent: Color,
    /** Filled controls — the active half of a toggle. */
    val accentStrong: Color,
    val onAccent: Color,
    val badgeBg: Color,
    val badgeBorder: Color,
    val badgeText: Color,
    /* The warm half of the palette — cream and clay. The client's design uses
       it for everything that is a CLAIM about the food rather than a fact of
       the app: "pesticide-free", "Fresh harvest". Keeping it apart from the
       greens is what stops a card turning into seven green pills. */
    val warmBg: Color,
    val warmBorder: Color,
    val warmText: Color,
    /** Cards lift off the page with this rather than a border, in light mode. */
    val cardShadow: Color,
    val iconTileBg: Color,
    /* Opaque, unlike `surface`, which in dark is a translucent white wash that
       only works painted over the page. A popup floats above an unknown
       backdrop, so it needs a colour that stands on its own. */
    val elevatedSurface: Color,
    /* Errors: a wrong password, a suspended account, a failed request. Text,
       fill and border are separate because an error notice is text on a tint,
       and the tint that reads as "red" on white is invisible on near-black. */
    val danger: Color,
    val dangerBg: Color,
    val dangerBorder: Color,
    /** Placeholder blocks while the catalogue loads — a shade, not a colour. */
    val skeleton: Color,
    val isDark: Boolean,
)

/* Lime on white fails to read — it is a colour built for a near-black page.
 * So light swaps the accent to green-700, which carries the same brand at a
 * contrast a phone in sunlight can actually resolve, and keeps lime for the
 * soft fills where it sits behind dark text rather than being the text. */
val GgLightColors = GgColors(
    /* A mint page rather than a white one, from the client's design: produce
       photography sits better on a tint, and a pure-white feed under a pure-
       white card leaves the cards with no edge at all. */
    background = Color(0xFFEDF6E9),
    surface = Color(0xFFFFFFFF),
    border = Color(0xFFDCE8D7),
    textPrimary = Color(0xFF13261A),
    textSecondary = Color(0xFF5A6B5F),
    accent = GgGreen700,
    accentStrong = GgGreen900,
    onAccent = Color.White,
    badgeBg = Color(0xFFDCFCE7),
    badgeBorder = Color(0xFFBBF7D0),
    badgeText = Color(0xFF166534),
    warmBg = Color(0xFFFDEAD7),
    warmBorder = Color(0xFFF8D7B4),
    warmText = Color(0xFF9A3412),
    cardShadow = Color(0x14143D1F),
    iconTileBg = Color(0xFFE3F3DC),
    elevatedSurface = Color(0xFFFFFFFF),
    danger = Color(0xFFB91C1C),          // red-700: 6.5:1 on white
    dangerBg = Color(0xFFFEF2F2),        // red-50
    dangerBorder = Color(0xFFFECACA),    // red-200
    skeleton = Color(0xFFE7EEE5),
    isDark = false,
)

val GgDarkColors = GgColors(
    background = GgInk,
    surface = Color(0x0DFFFFFF),      // white/5
    border = Color(0x1AFFFFFF),       // white/10
    textPrimary = Color.White,
    textSecondary = GgLime100.copy(alpha = 0.65f),
    accent = GgLime300,
    accentStrong = GgLime300,
    onAccent = GgInk,
    badgeBg = Color(0x2622C55E),
    badgeBorder = Color(0x4022C55E),
    badgeText = Color(0xFF86EFAC),
    warmBg = Color(0x26F97316),
    warmBorder = Color(0x40FB923C),
    warmText = Color(0xFFFDBA74),
    /* No shadow in the dark: a black glow under a dark card shows nothing.
       The border carries the edge there instead. */
    cardShadow = Color(0x00000000),
    iconTileBg = GgLime300.copy(alpha = 0.15f),
    elevatedSurface = Color(0xFF0D2315),
    danger = Color(0xFFFCA5A5),          // red-300: red-700 disappears on ink
    dangerBg = Color(0x1AEF4444),        // red-500/10
    dangerBorder = Color(0x40F87171),    // red-400/25
    skeleton = Color(0x14FFFFFF),        // white/8
    isDark = true,
)
