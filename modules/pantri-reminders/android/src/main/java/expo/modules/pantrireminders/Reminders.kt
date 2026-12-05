// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

package expo.modules.pantrireminders

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

/**
 * Local expiry reminders with nothing but the Android framework: AlarmManager to wake at the time, NotificationManager to
 * show, SharedPreferences to remember what is planned so a reboot (ReminderReceiver) can arm it again. No push, no
 * Firebase, no Google Play Services.
 */
object Reminders {
  const val CHANNEL = "expiry"
  const val ACTION_FIRE = "eu.gooseapps.flock.pantri.REMINDER_FIRE"
  private const val PREFS = "pantri_reminders"
  private const val KEY = "planned"
  /** A reminder missed while the phone was off still shows after a start if it is at most this late. */
  private const val LATE_MS = 12L * 60 * 60 * 1000

  class Item(val at: Long, val title: String, val body: String)

  private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun load(c: Context): List<Item> {
    val raw = prefs(c).getString(KEY, null) ?: return emptyList()
    return try {
      val a = JSONArray(raw)
      (0 until a.length()).map { val o = a.getJSONObject(it); Item(o.getLong("at"), o.getString("title"), o.getString("body")) }
    } catch (e: Exception) {
      emptyList()
    }
  }

  private fun save(c: Context, items: List<Item>) {
    val a = JSONArray()
    for (i in items) a.put(JSONObject().put("at", i.at).put("title", i.title).put("body", i.body))
    prefs(c).edit().putString(KEY, a.toString()).apply()
  }

  private fun pending(c: Context, i: Item): PendingIntent {
    val intent = Intent(ACTION_FIRE).setClass(c, ReminderReceiver::class.java)
      .setData(Uri.parse("pantri-reminder://at/${i.at}"))
      .putExtra("at", i.at).putExtra("title", i.title).putExtra("body", i.body)
    return PendingIntent.getBroadcast(c, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun arm(c: Context, i: Item) {
    val am = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    // inexact (no exact-alarm permission needed): a minutes-late "use soon" reminder is fine, and it is allowed in Doze
    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, i.at, pending(c, i))
  }

  fun ensureChannel(c: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val nm = c.getSystemService(NotificationManager::class.java)
    if (nm.getNotificationChannel(CHANNEL) != null) return
    val ch = NotificationChannel(CHANNEL, "Use soon", NotificationManager.IMPORTANCE_DEFAULT)
    ch.description = "A reminder before something in your pantry goes off"
    nm.createNotificationChannel(ch)
  }

  /** Cancels everything planned and plans exactly these. */
  fun replaceAll(c: Context, items: List<Item>) {
    val am = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    for (old in load(c)) am.cancel(pending(c, old))
    val now = System.currentTimeMillis()
    val keep = items.filter { it.at > now }
    save(c, keep)
    if (keep.isNotEmpty()) ensureChannel(c)
    for (i in keep) arm(c, i)
  }

  /** After a reboot or an update of the app: arm again what is still to come, show what the off phone just missed. */
  fun rearm(c: Context) {
    val now = System.currentTimeMillis()
    val items = load(c)
    val ahead = items.filter { it.at > now }
    for (i in items) if (i.at <= now && now - i.at <= LATE_MS) show(c, i)
    save(c, ahead)
    for (i in ahead) arm(c, i)
  }

  /** One alarm went off: show it and forget it. */
  fun fired(c: Context, at: Long, title: String, body: String) {
    save(c, load(c).filter { it.at != at })
    show(c, Item(at, title, body))
  }

  fun enabled(c: Context): Boolean = c.getSystemService(NotificationManager::class.java).areNotificationsEnabled()

  private fun show(c: Context, i: Item) {
    if (!enabled(c)) return
    ensureChannel(c)
    val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(c, CHANNEL) else @Suppress("DEPRECATION") Notification.Builder(c)
    val icon = c.resources.getIdentifier("ic_stat_flock", "drawable", c.packageName)
    b.setSmallIcon(if (icon != 0) icon else android.R.drawable.ic_dialog_info)
      .setContentTitle(i.title).setContentText(i.body).setStyle(Notification.BigTextStyle().bigText(i.body))
      .setAutoCancel(true)
    val launch = c.packageManager.getLaunchIntentForPackage(c.packageName)
    if (launch != null) {
      b.setContentIntent(PendingIntent.getActivity(c, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
    }
    c.getSystemService(NotificationManager::class.java).notify(i.at.hashCode(), b.build())
  }
}
