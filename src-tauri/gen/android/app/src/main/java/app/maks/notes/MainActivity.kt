package app.maks.notes

import android.Manifest
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.CalendarContract
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Base64
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.ActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONArray
import org.json.JSONObject

/** What the page cannot do by itself on Android: pick and write documents, share and open links. */
class MainActivity : TauriActivity() {
  private var page: WebView? = null
  private val opened = mutableListOf<String>()
  private val shared = mutableListOf<String>()
  private val tapped = mutableListOf<String>()
  private var picking: Int? = null
  private var asking: Int? = null

  private val open = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { picked(it) }
  private val create = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { picked(it) }

  private val ask = registerForActivityResult(ActivityResultContracts.RequestPermission()) { _ ->
    asking?.let { script("window.yadDroid?.done($it, [${Reminders.allowed(this)}])") }
    asking = null
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    fitAboveKeyboard()
    handleBack()
    queue(intent)
  }

  override fun onWebViewCreate(webView: WebView) {
    page = webView
    webView.addJavascriptInterface(Host(), "YadHost")
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)

    if (queue(intent)) script("window.yadDroid?.opened()")
  }

  // The page is kept clear of the system bars, the cutout and the keyboard.
  private fun fitAboveKeyboard() {
    val content = findViewById<View>(android.R.id.content)

    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val room = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or
          WindowInsetsCompat.Type.displayCutout() or
          WindowInsetsCompat.Type.ime()
      )
      view.setPadding(room.left, room.top, room.right, room.bottom)
      WindowInsetsCompat.CONSUMED
    }
  }

  // Back closes what is open in the page, and only then leaves the app, keeping it in memory.
  private fun handleBack() {
    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        val web = page ?: return leave()

        web.evaluateJavascript("!!window.yadPhone?.back()") { if (it != "true") leave() }
      }
    })
  }

  private fun leave() {
    moveTaskToBack(true)
  }

  private fun script(code: String) {
    runOnUiThread { page?.evaluateJavascript(code, null) }
  }

  // A file to open, or text another app shared.
  private fun queue(intent: Intent?): Boolean {
    if (intent == null) return false

    val note = intent.getStringExtra(Reminders.NOTE)

    if (note != null) {
      // The same intent comes back when the app is opened again from the recent apps.
      intent.removeExtra(Reminders.NOTE)
      Reminders.dismiss(this, note)
      synchronized(tapped) { tapped.add(note) }

      return true
    }

    val sending = intent.action == Intent.ACTION_SEND
    @Suppress("DEPRECATION")
    val stream = if (sending) intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM) else null
    val text = if (sending) intent.getCharSequenceExtra(Intent.EXTRA_TEXT) else null

    if (stream == null && text != null) {
      synchronized(shared) { shared.add(text.toString()) }

      return true
    }

    val uri = stream ?: intent.data ?: return false

    if (uri.scheme != "content") return false

    keep(uri, intent.flags)
    synchronized(opened) { opened.add(named(uri)) }

    return true
  }

  // Lets the file be read and written again after a restart, when the other app allows that.
  private fun keep(uri: Uri, flags: Int) {
    val access = flags and (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)

    try {
      contentResolver.takePersistableUriPermission(uri, access)
    } catch (_: SecurityException) {
    }
  }

  // The address of a document says nothing to a person, so its name rides along behind it.
  private fun named(uri: Uri): String {
    var name = "file.txt"

    contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
      if (it.moveToFirst() && !it.isNull(0)) name = it.getString(0)
    }

    return "$uri#/${name.replace('/', '_')}"
  }

  private fun document(path: String): Uri {
    val uri = Uri.parse(path.substringBefore('#'))
    require(uri.scheme == "content")

    return uri
  }

  private fun picked(result: ActivityResult) {
    val id = picking ?: return
    picking = null

    val paths = JSONArray()
    val data = result.data

    if (result.resultCode == Activity.RESULT_OK && data != null) {
      val clip = data.clipData
      val uris = if (clip != null) {
        (0 until clip.itemCount).map { clip.getItemAt(it).uri }
      } else {
        listOfNotNull(data.data)
      }

      for (uri in uris) {
        keep(uri, data.flags)
        paths.put(named(uri))
      }
    }

    script("window.yadDroid?.done($id, $paths)")
  }

  private fun answer(value: Any): String = JSONObject().put("ok", value).toString()

  private fun failure(reason: String): String = JSONObject().put("error", reason).toString()

  inner class Host {
    @JavascriptInterface
    fun pickOpen(id: Int) = runOnUiThread {
      picking = id
      open.launch(
        Intent(Intent.ACTION_OPEN_DOCUMENT)
          .addCategory(Intent.CATEGORY_OPENABLE)
          .setType("*/*")
          .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
      )
    }

    @JavascriptInterface
    fun pickSave(id: Int, name: String) = runOnUiThread {
      picking = id
      create.launch(
        Intent(Intent.ACTION_CREATE_DOCUMENT)
          .addCategory(Intent.CATEGORY_OPENABLE)
          .setType(if (name.endsWith(".txt")) "text/plain" else "application/octet-stream")
          .putExtra(Intent.EXTRA_TITLE, name)
      )
    }

    /** The document's bytes in base64. */
    @JavascriptInterface
    fun read(path: String): String = try {
      val bytes = contentResolver.openInputStream(document(path))!!.use { input ->
        val buffer = ByteArray(LIMIT + 1)
        var size = 0

        while (size < buffer.size) {
          val count = input.read(buffer, size, buffer.size - size)

          if (count < 0) break

          size += count
        }

        buffer.copyOf(size)
      }

      if (bytes.size > LIMIT) failure("big") else answer(Base64.encodeToString(bytes, Base64.NO_WRAP))
    } catch (_: Exception) {
      failure("missing")
    }

    @JavascriptInterface
    fun write(path: String, data: String): String = try {
      contentResolver.openOutputStream(document(path), "wt")!!.use { it.write(Base64.decode(data, Base64.NO_WRAP)) }
      answer(true)
    } catch (_: SecurityException) {
      failure("readonly")
    } catch (error: Exception) {
      failure(error.message ?: "write")
    }

    /** Files other apps asked Yadpad to open. */
    @JavascriptInterface
    fun launched(): String {
      val paths = synchronized(opened) { JSONArray(opened).also { opened.clear() } }

      return paths.toString()
    }

    /** Text other apps shared with Yadpad. */
    @JavascriptInterface
    fun sharedTexts(): String = synchronized(shared) { JSONArray(shared).also { shared.clear() } }.toString()

    @JavascriptInterface
    fun share(text: String) = runOnUiThread {
      val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)

      startActivity(Intent.createChooser(send, null))
    }

    @JavascriptInterface
    fun syncReminders(items: String, words: String) =
      Reminders.sync(applicationContext, JSONArray(items), JSONObject(words))

    /** Reminders that were delivered, snoozed or finished since the last call. */
    @JavascriptInterface
    fun reminderEvents(): String = Reminders.events(applicationContext)

    /** Notes whose notification was tapped. */
    @JavascriptInterface
    fun tappedReminders(): String = synchronized(tapped) { JSONArray(tapped).also { tapped.clear() } }.toString()

    @JavascriptInterface
    fun allowReminders(id: Int) = runOnUiThread {
      if (Reminders.allowed(this@MainActivity) || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
        script("window.yadDroid?.done($id, [${Reminders.allowed(this@MainActivity)}])")
      } else {
        asking = id
        ask.launch(Manifest.permission.POST_NOTIFICATIONS)
      }
    }

    @JavascriptInterface
    fun notificationSettings() = runOnUiThread {
      val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
      } else {
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))
      }

      startActivity(intent)
    }

    /** Opens a filled-in event in the phone's calendar. Nothing is added until the person saves it. */
    @JavascriptInterface
    fun addToCalendar(title: String, at: String): Boolean = try {
      startActivity(
        Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
          .putExtra(CalendarContract.Events.TITLE, title)
          .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, at.toLong())
          .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, at.toLong() + 30 * 60 * 1000)
      )
      true
    } catch (_: ActivityNotFoundException) {
      false
    }

    /** Only the three pages where a free service hands out keys. */
    @JavascriptInterface
    fun openKeys(service: String) = runOnUiThread {
      val address = when (service) {
        "OpenRouter" -> "https://openrouter.ai/keys"
        "Groq" -> "https://console.groq.com/keys"
        "Gemini" -> "https://aistudio.google.com/apikey"
        else -> return@runOnUiThread
      }

      try {
        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(address)))
      } catch (_: ActivityNotFoundException) {
      }
    }

    /** Colours the strips behind the system bars like the theme. */
    @JavascriptInterface
    fun bars(color: String, light: Boolean) = runOnUiThread {
      window.decorView.setBackgroundColor(Color.parseColor(color))

      WindowCompat.getInsetsController(window, window.decorView).apply {
        isAppearanceLightStatusBars = light
        isAppearanceLightNavigationBars = light
      }
    }
  }

  private companion object {
    const val LIMIT = 2 * 1024 * 1024
  }
}
