// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

package expo.modules.pantrireminders

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** A reminder alarm went off (ACTION_FIRE), or the phone started or the app was updated (arm what is planned again). */
class ReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      Reminders.ACTION_FIRE -> Reminders.fired(
        context,
        intent.getLongExtra("at", 0L),
        intent.getStringExtra("title") ?: return,
        intent.getStringExtra("body") ?: "",
      )
      Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> Reminders.rearm(context)
    }
  }
}
