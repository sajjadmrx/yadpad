<p align="center"><img src="brand/yad/yad-desktop-dark.svg" width="96" alt="Yadpad logo"></p>

<h1 align="center">Yadpad</h1>

<p align="center"><b>The notepad your computer should have come with.</b><br>
A free replacement for Windows Notepad, Mac TextEdit, the plain text editor on Linux and the notes app on your Android phone.</p>

<p align="center">
  <a href="https://github.com/sajjadmrx/yadpad/releases"><img src="https://img.shields.io/github/v/release/sajjadmrx/yadpad?label=version&color=0c7a5b" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/Windows-supported-0c7a5b" alt="Windows">
  <img src="https://img.shields.io/badge/Android-7%2B-0c7a5b" alt="Android 7 or newer">
  <img src="https://img.shields.io/badge/Linux-x64-0c7a5b" alt="Linux x64">
  <img src="https://img.shields.io/badge/macOS-early-0c7a5b" alt="macOS, early version">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0c7a5b" alt="MIT license"></a>
</p>

<p align="center"><b>English</b> · <a href="README.fa.md">فارسی</a></p>

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/hero-dark.webp"><img src=".github/assets/hero.webp" alt="Yadpad with an English and a Persian note side by side, and its notes on a phone"></picture>

<div align="center">

### Download

| Windows | Mac | Linux | Android |
| --- | --- | --- | --- |
| [windows-setup.exe](https://github.com/sajjadmrx/yadpad/releases/latest) | [Apple chip](https://github.com/sajjadmrx/yadpad/releases/latest)<br>[Intel](https://github.com/sajjadmrx/yadpad/releases/latest) | [AppImage, deb or rpm](https://github.com/sajjadmrx/yadpad/releases/latest) | [android-arm64.apk](https://github.com/sajjadmrx/yadpad/releases/latest) |

On a Mac with an M1 or newer, take `mac-apple-silicon.dmg`. On an older one, take `mac-intel.dmg`. Android needs a 64-bit phone with Android 7 or newer.

</div>

<table align="center">
  <tr>
    <td align="center" width="25%"><h3>0</h3>accounts, ads<br>or telemetry</td>
    <td align="center" width="25%"><h3>&lt; 10 MB</h3>to download<br>on Windows</td>
    <td align="center" width="25%"><h3>4</h3>systems: Windows, Mac,<br>Linux and Android</td>
    <td align="center" width="25%"><h3>5</h3>interface<br>languages</td>
  </tr>
</table>

## Why replace the notepad you have

Every system comes with a notepad, and most of us never look for another one. Yadpad opens as simply and
does the same job, then goes further:

- **It opens the same files, and more.** Text, Markdown, logs, settings files, YAML, TOML, XML, CSV and other
  plain text open and save with Ctrl+S as usual. You can make Yadpad your default app for them.
- **JSON files open as a viewer.** The tab shows the file as a tree you can fold and search.
- **Notes don't need a file.** Start typing and it's saved. Every note stays searchable, and a deleted one
  can be restored for 30 days.
- **It does more than plain text.** Checklists, tables, pictures, reminders, voice typing and readable JSON
  are there when you need them, and out of sight when you don't.
- **It's the same everywhere.** One app on Windows, Mac, Linux and Android, instead of a different notepad
  on each.
- **It's built for right to left.** Persian and Arabic notes sit properly beside English ones, with
  Persian fonts included and Jalali dates in the slash menu.
- **It stays quiet.** No account and no ads. The buttons fade while you write, and your notes stay on your
  device.

If Yadpad is useful to you, a ⭐ on GitHub helps other people find it.

## See it work

<p align="center"><img src=".github/assets/demo.gif" alt="Typing a note, inserting today's date from the slash menu, then pasting JSON that turns into a tree"><br><sub>Type <code>/</code> for the date, paste JSON and read it as a tree</sub></p>

## Features

<table>
  <tr>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/focus-dark.webp"><img src=".github/assets/focus.webp" alt="A note in focus mode, with only the middle lines bright"></picture><br><b>Focus mode</b><br>Everything fades except the lines you're writing. Turn it on for one note, or for every new one.</td>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/slash-dark.webp"><img src=".github/assets/slash.webp" alt="The slash menu with dates, the time and commands"></picture><br><b>Slash menu</b><br>Type <code>/</code> for dates, the time, headings, your own snippets and AI commands.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/json-dark.webp"><img src=".github/assets/json.webp" alt="A pasted JSON document shown as a tree"></picture><br><b>JSON you can read</b><br>Paste JSON and it becomes a tree you can fold, format and copy.</td>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/remind-dark.webp"><img src=".github/assets/remind.webp" alt="The reminder picker with quick times and a calendar"></picture><br><b>Reminders</b><br>A note can come back at a set time. On Windows and Android it arrives even when Yadpad is closed.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/phone-dark.webp"><img src=".github/assets/phone.webp" alt="Notes as cards on a phone, in English and in Persian"></picture><br><b>Made for phones too</b><br>On Android your notes are a grid of cards, with search and pins.</td>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/themes-dark.webp"><img src=".github/assets/themes.webp" alt="The same note in five themes"></picture><br><b>Five themes</b><br>Dark, Light, Snow, Batman and GitHub.</td>
  </tr>
</table>

- **Writing**: headings, lists, checklists, quotes, tables, pictures and emoji, with find and replace,
  tabs and two notes side by side.
- **Voice typing**: English and Persian, recognised on your own device, with spoken punctuation. The
  speech model downloads once, about 190 MB for English and 575 MB for Persian.
- **AI, only if you want it**: OpenAI, Anthropic, OpenRouter, Groq, Gemini, Ollama or any
  OpenAI-compatible service, with your own key.
- **Posts**: split a long text to fit X, Threads, Bluesky or Telegram, and check its length for LinkedIn
  and Instagram.
- **Languages**: English, Persian, Arabic, Spanish and Turkish.

## Install

Yadpad has no paid Windows or Apple certificate yet, so your system may warn you the first time:

- **Windows**: if you see "Windows protected your PC", choose **More info**, then **Run anyway**.
- **Mac**: if macOS blocks it, open **System Settings > Privacy & Security** and choose **Open Anyway**.
- **Linux**: make the AppImage executable before you open it.
- **Android**: allow your browser or file manager to install apps when it asks.

Every release has a `SHA256SUMS.txt` file, so you can check that your download is the original.

## FAQ

<details>
<summary><b>How do I make it my default notepad?</b></summary>

- **Windows**: in Yadpad, open **Settings > General > Open Windows default apps**, then choose Yadpad for
  `.txt` and any other text files.
- **Mac**: select a text file in Finder, choose **File > Get Info**, pick Yadpad under **Open with**, then
  **Change All**.
- **Linux**: use your file manager's **Open With** setting for a text file.

Your system's own notepad stays installed, so you can switch back any time.

</details>

<details>
<summary><b>Do my notes sync between my phone and computer?</b></summary>

No. Each device keeps its own notes, and there is no account.

</details>

<details>
<summary><b>What does Yadpad send over the internet?</b></summary>

Nothing on its own. It goes online when you download a speech model, use a font from the web, or use the
AI features. What you send to the AI goes to the service you chose. API keys are kept in the system
keychain on computers, and in the app's private storage on Android.

</details>

<details>
<summary><b>How well tested is it?</b></summary>

Windows and Android have been used the most. The Linux build passes an automated click-through test. The
Mac version is new and has had very little testing. If something is off, please
[open an issue](https://github.com/sajjadmrx/yadpad/issues).

</details>

<details>
<summary><b>Do reminders work when Yadpad is closed?</b></summary>

On Windows and Android, yes. On Mac and Linux they show only while Yadpad is open.

</details>

<details>
<summary><b>Is there a version for iPhone?</b></summary>

Not at the moment.

</details>

## Building from source

Yadpad is a [Tauri 2](https://tauri.app) app: Rust in `src-tauri/`, plain JavaScript in `ui/`.

```sh
bun install
bun run dev     # run it
bun run test    # tests
```

[The build guide](docs/building.md) lists what you need to install first, and covers Android.

## Credits

- Speech recognition by [whisper.cpp](https://github.com/ggerganov/whisper.cpp), with the
  [Nava](https://huggingface.co/Nimruz/Nava-ggml) model for Persian.
- Fonts: [Vazirmatn](https://github.com/rastikerdar/vazirmatn),
  [Sahel](https://github.com/rastikerdar/sahel-font),
  [Estedad](https://github.com/aminabedi68/Estedad) and
  [Dastkhat](https://github.com/dastyar-io/dastkhat-font).

## The name

*Yad* (یاد) is Persian for memory, and a *yaddasht* (یادداشت) is a note. Yadpad is a pad for the things
you want to remember.

## License

[MIT](LICENSE). The fonts in `ui/fonts/` keep their own licenses, which are in that folder, and
the speech models have their own terms.
