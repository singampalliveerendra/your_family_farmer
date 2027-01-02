package com.gogrameen.app.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.gogrameen.app.Lang
import com.gogrameen.app.ui.theme.GgTheme

/* The bar along the bottom: the app's one piece of permanent navigation.
 *
 * Before this there was only a back arrow, so getting from a product back to
 * the account meant pressing back until something familiar appeared. A bar is
 * what everyone who uses WhatsApp already knows how to use.
 *
 * THREE tabs, not the five in the design. Cart and Orders belong to a cart that
 * does not exist yet, and a tab that opens an apology is worse than a tab that
 * is not there — there is room to add both without moving anything.
 *
 * Labels carry both languages ("కోత / Harvest"), which is the one place the
 * design's bilingual idea earns its width: these are three short words that
 * never change, and a person who has not found the language toggle yet can
 * still read one of the two. Everywhere else the app follows the toggle. */
enum class Tab(val icon: ImageVector) {
    Home(Icons.Filled.Home),
    Harvest(Icons.AutoMirrored.Filled.List),
    Account(Icons.Filled.Person),
    ;

    /* Telugu first in Telugu mode, English first in English mode — the
       language you chose leads, the other one is still there to fall back on. */
    fun label(lang: Lang): String = when (this) {
        Home -> if (lang == Lang.EN) "Home / హోమ్" else "హోమ్ / Home"
        Harvest -> if (lang == Lang.EN) "Harvest / కోత" else "కోత / Harvest"
        Account -> if (lang == Lang.EN) "Account / ఖాతా" else "ఖాతా / Account"
    }

    /* What a screen reader says: one language, no slash read out as "slash". */
    fun spoken(lang: Lang): String = when (this) {
        Home -> if (lang == Lang.EN) "Home" else "హోమ్"
        Harvest -> if (lang == Lang.EN) "Today's harvest" else "నేటి కోత"
        Account -> if (lang == Lang.EN) "Account" else "ఖాతా"
    }
}

@Composable
fun GgBottomBar(
    current: Tab,
    lang: Lang,
    onSelect: (Tab) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = GgTheme.colors
    Column(modifier = modifier.fillMaxWidth().background(colors.surface)) {
        HorizontalDivider(color = colors.border)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 4.dp, vertical = 6.dp)
                .selectableGroup(),
            horizontalArrangement = Arrangement.SpaceEvenly,
        ) {
            Tab.entries.forEach { tab ->
                TabButton(
                    tab = tab,
                    selected = tab == current,
                    lang = lang,
                    onClick = { onSelect(tab) },
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

@Composable
private fun TabButton(
    tab: Tab,
    selected: Boolean,
    lang: Lang,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = GgTheme.colors
    /* Animated so a tap reads as a move rather than a redraw. 160ms: felt, not
       waited for. */
    val tint by animateColorAsState(
        targetValue = if (selected) colors.accent else colors.textSecondary,
        label = "tab-tint",
    )

    Column(
        modifier = modifier
            .heightIn(min = TouchTarget + 10.dp)
            .clip(RoundedCornerShape(14.dp))
            .selectable(selected = selected, role = Role.Tab, onClick = onClick)
            /* One spoken name per tab. The visible label carries both
               languages with a slash, which a screen reader reads out as
               "slash" — so the label itself is hidden and this stands in. */
            .semantics { contentDescription = tab.spoken(lang) }
            .padding(vertical = 6.dp, horizontal = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        /* The selected tab's icon sits on a soft green pill. On a bar where
           the labels are small and bilingual, colour alone was not enough to
           find the current tab at a glance. */
        Box(
            modifier = Modifier
                .height(28.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(if (selected) colors.badgeBg else Color.Transparent)
                .padding(horizontal = 14.dp),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = tab.icon,
                contentDescription = null,
                tint = tint,
                modifier = Modifier.size(20.dp),
            )
        }
        Spacer(Modifier.height(3.dp))
        Text(
            text = tab.label(lang),
            color = tint,
            fontSize = 10.sp,
            lineHeight = 12.sp,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            maxLines = 2,
            textAlign = TextAlign.Center,
            modifier = Modifier.decorative(),
        )
    }
}
