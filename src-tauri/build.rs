use std::{env, fs, path::PathBuf};

/// The speech engine uses Vulkan. A computer without it must still be able to start Yad, so the
/// library is loaded only when first needed, and a copy is shipped for computers that have none.
fn vulkan() {
    println!("cargo:rustc-link-arg=/DELAYLOAD:vulkan-1.dll");
    println!("cargo:rustc-link-lib=delayimp");

    let target = PathBuf::from("redist/vulkan-1.dll");

    if target.exists() {
        return;
    }

    let system = PathBuf::from(env::var_os("SystemRoot").expect("SystemRoot"));
    fs::create_dir_all("redist").expect("redist folder");
    fs::copy(system.join("System32/vulkan-1.dll"), target)
        .expect("vulkan-1.dll: install the Vulkan SDK with its runtime");
}

/// whisper-rs-sys asks for Windows' advapi32 whenever the computer building it runs Windows. An
/// empty library with that name satisfies Android's linker.
fn android() {
    let out = PathBuf::from(env::var_os("OUT_DIR").expect("OUT_DIR"));

    fs::write(out.join("libadvapi32.a"), "!<arch>\n").expect("stub library");
    println!("cargo:rustc-link-search=native={}", out.display());
}

fn main() {
    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("android") {
        android();
    }

    if env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc") {
        vulkan();
    }

    tauri_build::build()
}
