# Yadpad · یادپد

A quiet place to write, on Windows, macOS, Linux and Android. It can replace Notepad, and it speaks
Persian as well as it speaks English.

یادپد یه دفتر یادداشت ساده و بی‌سروصدا برای ویندوز، مک، لینوکس و اندرویده که می‌تونه جای Notepad بشینه

## Download

Get the latest version from the [releases page](https://github.com/sajjadmrx/yadpad/releases).

| Your device | File |
|---|---|
| Windows | `windows-setup.exe` |
| Mac with an Apple chip (M1 or newer) | `mac-apple-silicon.dmg` |
| Linux | `.AppImage`, `.deb` or `.rpm` |
| Android phone (64-bit, Android 7 or newer) | `android-arm64.apk` |

The Windows and Mac files don't have a paid certificate yet, so your system may warn you the first
time. The release notes explain how to open them.

## Features

- **Writing:** headings, lists, checklists, quotes, tables, JSON blocks, pictures and emoji, with
  focus mode and find and replace.
- **Files:** open and save `.txt`, `.md`, `.log` and `.json` files, or set Yadpad as their default
  app.
- **Notes:** search, pin, and restore deleted notes. On a phone they are a grid of cards.
- **Slash menu:** type `/` for Jalali and Gregorian dates, the time, your own snippets and AI
  commands.
- **Reminders:** a note can come back at a set time, with Jalali dates in Persian. On Windows and Android they
  arrive with Yadpad closed. On macOS and Linux they show while it is open.
- **Voice typing:** Persian and English, recognised on your own device, with spoken punctuation.
- **AI, if you want it:** OpenAI, Anthropic, OpenRouter, Groq, Gemini, Ollama or any
  OpenAI-compatible service. OpenRouter, Groq and Gemini have free models.
- **Posts:** split a text to fit X, Threads, Bluesky or Telegram, and check its length for LinkedIn
  and Instagram.
- **Look:** five themes, several Persian fonts, and an interface in English, Persian, Arabic,
  Spanish and Turkish.

## Privacy

Notes stay on your device. Your voice is never sent online: the speech model is downloaded once
(about 575 MB for Persian, 190 MB for English) and runs locally.

The AI features are the exception. What you send to them goes to the service you chose. API keys
are kept in the system keychain on desktop, and in the app's private storage on Android.

Phone and computer notes are separate. There is no sync.

## Building

Yadpad is a [Tauri 2](https://tauri.app) app: Rust in `src-tauri/`, plain JavaScript in `ui/`.

You need [Rust](https://rustup.rs), [Bun](https://bun.sh) and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/). The speech engine also needs LLVM
(`libclang`), and on Windows the Vulkan SDK 1.4.321.1. `.cargo/config.toml` expects it in
`C:\VulkanSDK\1.4.321.1` unless `VULKAN_SDK` is already set.

```sh
bun install
bun run dev                       # run while developing
bun run build --bundles nsis      # Windows installer
bun run test                      # JavaScript and Rust tests
```

For Android you also need the Android SDK, NDK and JDK 21.

```sh
bun run build:android             # arm64 APK
```

Without a release key the APK is signed with the local debug key, which is fine for your own phone but
not for sharing. To sign it properly, set `ANDROID_KEYSTORE` to the keystore file and
`ANDROID_KEYSTORE_PASSWORD` to its password. On GitHub, the Android workflow reads the repository
secrets `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD`.

Windows and Android have been used the most. The Linux build passes an automated click-through test.
The macOS build is new, supports Apple chips only and has had very little testing.

## Credits

- Speech recognition by [whisper.cpp](https://github.com/ggerganov/whisper.cpp), with the
  [Nava](https://huggingface.co/Nimruz/Nava-ggml) model for Persian.
- Fonts: [Vazirmatn](https://github.com/rastikerdar/vazirmatn),
  [Sahel](https://github.com/rastikerdar/sahel-font),
  [Estedad](https://github.com/aminabedi68/Estedad) and
  [Dastkhat](https://github.com/dastyar-io/dastkhat-font).

## License

[MIT](LICENSE). The fonts in `ui/fonts/` keep their own licenses, which are in that folder, and
the speech models have their own terms.
