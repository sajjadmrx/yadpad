# Building Yadpad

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

## Android

You also need the Android SDK, NDK and JDK 21.

```sh
bun run build:android             # arm64 APK
```

### Signing

Without a release key the APK is signed with the local debug key, which is fine for your own phone but
not for sharing. To sign it properly, set `ANDROID_KEYSTORE` to the keystore file and
`ANDROID_KEYSTORE_PASSWORD` to its password. On GitHub, the Android workflow reads the repository
secrets `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD`.
