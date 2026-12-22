package app.maks.notes

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

/**
 * Reminders the phone delivers with the app closed. The notes stay the source of truth: the page sends its whole list,
 * and what happened while it was away waits in a queue for it.
 */
object Reminders {
  const val NOTE = "app.maks.notes.NOTE"
  private const val FIRE = "app.maks.notes.FIRE"
  private const val SNOOZE = "app.maks.notes.SNOOZE"
  private const val DONE = "app.maks.notes.DONE"
  private const val CHANNEL = "reminders"
  private const val WAIT = 10 * 60 * 1000L

  private fun store(context: Context) = context.getSharedPreferences("reminders", Context.MODE_PRIVATE)

  private fun items(context: Context) = JSONObject(store(context).getString("items", null) ?: "{}")

  private fun words(context: Context) = JSONObject(store(context).getString("words", null) ?: "{}")

  private fun keep(context: Context, items: JSONObject) {
    store(context).edit().putString("items", items.toString()).commit()
  }

  private fun link(id: String): Uri = Uri.parse("yadpad://note/$id")

  private fun signal(context: Context, action: String, id: String): PendingIntent {
    val intent = Intent(action, link(id), context, ReminderReceiver::class.java)

    return PendingIntent.getBroadcast(
      context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  private fun arm(context: Context, id: String, at: Long) {
    val alarms = context.getSystemService(AlarmManager::class.java)
    val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()

    if (exact) {
      alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, signal(context, FIRE, id))
    } else {
      alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, signal(context, FIRE, id))
    }
  }

  @Synchronized
  fun sync(context: Context, list: JSONArray, words: JSONObject) {
    val before = items(context)
    val after = JSONObject()
    val now = System.currentTimeMillis()

    for (index in 0 until list.length()) {
      val item = list.getJSONObject(index)
      val id = item.getString("id")

      // One that is already over is not started again, but one the phone is late with still comes.
      if (item.getLong("at") > now || before.has(id)) after.put(id, item)
    }

    for (id in before.keys()) {
      if (!after.has(id)) context.getSystemService(AlarmManager::class.java).cancel(signal(context, FIRE, id))
    }

    store(context).edit().putString("words", words.toString()).commit()
    keep(context, after)
    rearm(context)
  }

  /** Alarms are forgotten when the phone restarts. */
  @Synchronized
  fun rearm(context: Context) {
    val items = items(context)

    for (id in items.keys()) arm(context, id, items.getJSONObject(id).getLong("at"))
  }

  @Synchronized
  fun events(context: Context): String {
    val events = store(context).getString("events", null) ?: "[]"
    store(context).edit().remove("events").commit()

    return events
  }

  private fun report(context: Context, id: String, was: Long, at: Long) {
    val events = JSONArray(store(context).getString("events", null) ?: "[]")
    events.put(JSONObject().put("id", id).put("was", was).put("at", at))
    store(context).edit().putString("events", events.toString()).commit()
  }

  @Synchronized
  fun handle(context: Context, intent: Intent) {
    val id = intent.data?.lastPathSegment

    if (id == null) {
      rearm(context)

      return
    }

    when (intent.action) {
      FIRE -> fire(context, id)
      SNOOZE -> snooze(context, id)
      DONE -> dismiss(context, id)
    }
  }

  private fun fire(context: Context, id: String) {
    val items = items(context)
    val item = items.optJSONObject(id) ?: return

    show(context, id, item.getString("title"))
    items.remove(id)
    keep(context, items)
    report(context, id, item.getLong("at"), 0)
    // Kept for a snooze, after the reminder itself is over.
    store(context).edit().putString("title:$id", item.getString("title")).commit()
  }

  private fun snooze(context: Context, id: String) {
    val at = System.currentTimeMillis() + WAIT
    val title = store(context).getString("title:$id", null) ?: ""
    val items = items(context)

    dismiss(context, id)
    // A new reminder set in the meantime wins.
    if (items.has(id)) return

    keep(context, items.put(id, JSONObject().put("id", id).put("title", title).put("at", at)))
    report(context, id, 0, at)
    arm(context, id, at)
  }

  fun dismiss(context: Context, id: String) {
    NotificationManagerCompat.from(context).cancel(id, 1)
    store(context).edit().remove("title:$id").commit()
  }

  fun allowed(context: Context): Boolean = NotificationManagerCompat.from(context).areNotificationsEnabled()

  private fun show(context: Context, id: String, title: String) {
    val words = words(context)
    val heading = words.optString("heading", "Yadpad")

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      context.getSystemService(NotificationManager::class.java).createNotificationChannel(
        NotificationChannel(CHANNEL, heading, NotificationManager.IMPORTANCE_HIGH)
      )
    }

    val open = Intent(context, MainActivity::class.java)
      .setData(link(id))
      .putExtra(NOTE, id)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    val notification = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(R.drawable.ic_reminder)
      .setContentTitle(title)
      .setContentText(heading)
      .setCategory(NotificationCompat.CATEGORY_REMINDER)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setDefaults(NotificationCompat.DEFAULT_ALL)
      // A locked screen says there is a reminder, not what it is about.
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
      .setAutoCancel(true)
      .setContentIntent(
        PendingIntent.getActivity(
          context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
      )
      .addAction(0, words.optString("done", "Done"), signal(context, DONE, id))
      .addAction(0, words.optString("snooze", "Snooze"), signal(context, SNOOZE, id))
      .build()

    val granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
      PackageManager.PERMISSION_GRANTED

    if (granted) NotificationManagerCompat.from(context).notify(id, 1, notification)
  }
}

/** Alarms, the notification's buttons, and restarts or updates that drop the alarms. */
class ReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    Reminders.handle(context, intent)
  }
}
