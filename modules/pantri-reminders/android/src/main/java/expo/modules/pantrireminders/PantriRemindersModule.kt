// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

package expo.modules.pantrireminders

import android.Manifest
import android.content.Context
import android.os.Build
import expo.modules.interfaces.permissions.PermissionsResponse
import expo.modules.interfaces.permissions.PermissionsStatus
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class PlannedItem : Record {
  @Field var at: Double = 0.0
  @Field var title: String = ""
  @Field var body: String = ""
}

/**
 * The use-soon reminders' native side (see Reminders.kt). JavaScript hands over the whole plan; this schedules it with
 * AlarmManager and shows it with NotificationManager. The notification permission is the system's POST_NOTIFICATIONS.
 */
class PantriRemindersModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("PantriReminders")

    /** { granted, canAskAgain } for showing notifications. */
    AsyncFunction("permission") { promise: Promise -> readPermission(promise) }

    /** Asks (Android 13 and later show the system prompt, once per question) and answers like `permission`. */
    AsyncFunction("askPermission") { promise: Promise ->
      Reminders.ensureChannel(context)
      if (Build.VERSION.SDK_INT >= 33) {
        val perms = appContext.permissions
        if (perms == null) promise.resolve(answer(false, false)) else perms.askForPermissions({ readPermission(promise) }, Manifest.permission.POST_NOTIFICATIONS)
      } else {
        readPermission(promise)
      }
    }

    /** Replaces every planned reminder with these. */
    AsyncFunction("replaceAll") { items: List<PlannedItem> ->
      Reminders.replaceAll(context, items.map { Reminders.Item(it.at.toLong(), it.title, it.body) })
    }
  }

  private fun answer(granted: Boolean, canAskAgain: Boolean) = mapOf("granted" to granted, "canAskAgain" to canAskAgain)

  private fun readPermission(promise: Promise) {
    val enabled = Reminders.enabled(context)
    val perms = appContext.permissions
    if (Build.VERSION.SDK_INT < 33 || perms == null) {
      promise.resolve(answer(enabled, enabled))
      return
    }
    perms.getPermissions({ map: Map<String, PermissionsResponse> ->
      val granted = enabled && map.all { it.value.status == PermissionsStatus.GRANTED }
      promise.resolve(answer(granted, map.all { it.value.canAskAgain }))
    }, Manifest.permission.POST_NOTIFICATIONS)
  }
}
