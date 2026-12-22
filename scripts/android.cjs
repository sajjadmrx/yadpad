#!/usr/bin/env node
'use strict';

// Builds the Android app. The speech engine is C++, so CMake, bindgen and the C++ runtime have to be
// pointed at the NDK before Tauri starts.
//
//   node scripts/android.cjs                    release APK for phones (arm64)
//   node scripts/android.cjs emulator           debug APK for the emulator (x86_64)
//   node scripts/android.cjs emulator release   release APK for the emulator

const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const sdk = process.env.ANDROID_HOME;

if (!sdk) throw new Error('Set ANDROID_HOME to the Android SDK folder');

const newest = folder =>
  fs
    .readdirSync(folder)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .at(-1);

// The versions the app is known to build with, or the newest installed when those are missing.
const pick = (folder, known) => {
  const all = path.join(sdk, folder);

  return path.join(all, fs.existsSync(path.join(all, known)) ? known : newest(all));
};

const ndk = process.env.NDK_HOME || pick('ndk', '25.1.8937393');
const cmake = path.join(pick('cmake', '3.22.1'), 'bin');
const host = { win32: 'windows-x86_64', darwin: 'darwin-x86_64', linux: 'linux-x86_64' }[process.platform];
const llvm = path.join(ndk, 'toolchains', 'llvm', 'prebuilt', host);
const exe = process.platform === 'win32' ? '.exe' : '';

const emulator = process.argv[2] === 'emulator';
const [target, triple, abi] = emulator
  ? ['x86_64', 'x86_64-linux-android', 'x86_64']
  : ['aarch64', 'aarch64-linux-android', 'arm64-v8a'];

const slashed = file => file.replaceAll('\\', '/');
const builtins = path.join(llvm, 'lib64', 'clang', newest(path.join(llvm, 'lib64', 'clang')), 'include');

const env = {
  ...process.env,
  NDK_HOME: ndk,
  ANDROID_NDK_ROOT: ndk,
  CMAKE: path.join(cmake, `cmake${exe}`),
  CMAKE_GENERATOR: 'Ninja',
  CMAKE_MAKE_PROGRAM: slashed(path.join(cmake, `ninja${exe}`)),
  CMAKE_TOOLCHAIN_FILE: slashed(path.join(ndk, 'build', 'cmake', 'android.toolchain.cmake')),
  CMAKE_ANDROID_ARCH_ABI: abi,
  CMAKE_ANDROID_NDK: slashed(ndk),
  CMAKE_ANDROID_API: '24',
  CMAKE_ANDROID_ABI: abi,
  CMAKE_ANDROID_PLATFORM: 'android-24',
  // whisper-rs-sys adds MSVC's /utf-8 whenever the computer runs Windows. Naming the flags here
  // replaces its list.
  CMAKE_CXX_FLAGS: '-fPIC -fexceptions -frtti -funwind-tables -fstack-protector-strong',
  BINDGEN_EXTRA_CLANG_ARGS: [
    `--target=${triple}24`,
    `--sysroot="${slashed(path.join(llvm, 'sysroot'))}"`,
    `-isystem "${slashed(builtins)}"`,
  ].join(' '),
};

// The emulator runs on the computer's own processor. Without these the speech engine is built for
// the oldest x86 there is and is far too slow to try.
if (emulator) {
  for (const flag of ['SSE42', 'AVX', 'AVX2', 'FMA', 'F16C']) env[`GGML_${flag}`] = 'ON';
}

// The toolchain file reads ANDROID_ABI and ANDROID_PLATFORM, which only reach CMake through a file.
const toolchain = path.join(__dirname, '..', 'src-tauri', 'target', `android-${abi}.cmake`);

fs.mkdirSync(path.dirname(toolchain), { recursive: true });
fs.writeFileSync(
  toolchain,
  `set(ANDROID_ABI ${abi})\nset(ANDROID_PLATFORM android-24)\ninclude("${env.CMAKE_TOOLCHAIN_FILE}")\n`,
);
env.CMAKE_TOOLCHAIN_FILE = slashed(toolchain);

// The C++ runtime the speech engine needs, packed beside it.
const libs = path.join(__dirname, '..', 'src-tauri', 'gen', 'android', 'app', 'src', 'main', 'jniLibs', abi);

fs.mkdirSync(libs, { recursive: true });
fs.copyFileSync(
  path.join(llvm, 'sysroot', 'usr', 'lib', triple, 'libc++_shared.so'),
  path.join(libs, 'libc++_shared.so'),
);

if (process.env.ANDROID_KEYSTORE && !fs.existsSync(process.env.ANDROID_KEYSTORE)) {
  throw new Error(`ANDROID_KEYSTORE points to a file that does not exist: ${process.env.ANDROID_KEYSTORE}`);
}

if (!process.env.ANDROID_KEYSTORE) console.warn('ANDROID_KEYSTORE is not set: signing with the debug key');

const kind = emulator && process.argv[3] !== 'release' ? '--debug ' : '';

execSync(`bun run tauri android build ${kind}--target ${target} --apk`, { env, stdio: 'inherit' });
