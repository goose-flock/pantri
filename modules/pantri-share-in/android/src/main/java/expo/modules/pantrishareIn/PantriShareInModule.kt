// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

package expo.modules.pantrishareIn

import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The text share target's native side. Android lists Pantri in the share sheet for plain text (the
 * intent filter comes from plugins/withShareTarget.js); this module hands the text to JavaScript.
 *  - getInitialText: the current activity's intent, when it is ACTION_SEND with a text/plain type.
 *  - OnNewIntent: the same check on a new intent (a share while Pantri is open); sends the event "onText".
 * In both cases the text is cut at 16 KB on the last new line before the limit, and the intent is turned into ACTION_MAIN
 * (its text removed) so a rotation or a resume does not deliver the same text twice.
 */
class PantriShareInModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PantriShareIn")

    Events("onText")

    Function<String?>("getInitialText") {
      takeText(appContext.currentActivity?.intent)
    }

    OnNewIntent { intent ->
      val text = takeText(intent)
      if (text != null) sendEvent("onText", mapOf("text" to text))
    }
  }

  private fun takeText(intent: Intent?): String? {
    if (intent == null || intent.action != Intent.ACTION_SEND) return null
    val type = intent.type
    if (type == null || !type.startsWith("text/plain")) return null
    val raw = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
    intent.action = Intent.ACTION_MAIN
    intent.removeExtra(Intent.EXTRA_TEXT)
    return raw?.let { cut(it) }
  }

  companion object {
    const val MAX_BYTES = 16 * 1024

    /** At most MAX_BYTES of UTF-8, ending at the last new line before the limit (or at a character boundary when there is none). */
    fun cut(text: String): String {
      var bytes = 0
      var end = 0
      while (end < text.length) {
        val cp = text.codePointAt(end)
        val size = when {
          cp < 0x80 -> 1
          cp < 0x800 -> 2
          cp < 0x10000 -> 3
          else -> 4
        }
        if (bytes + size > MAX_BYTES) break
        bytes += size
        end += Character.charCount(cp)
      }
      if (end >= text.length) return text
      val nl = text.lastIndexOf('\n', end - 1)
      return if (nl > 0) text.substring(0, nl) else text.substring(0, end)
    }
  }
}
