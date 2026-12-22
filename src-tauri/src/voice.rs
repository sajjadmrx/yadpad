//! Voice typing: speech models downloaded on request, and recognition on this computer.
use crate::{curl_program, err, ResultS};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs,
    io::Read,
    path::{Path, PathBuf},
    process::{Child, Stdio},
    sync::{Arc, Mutex},
};
use tauri::{ipc, State};
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

pub struct Model {
    lang: &'static str,
    file: &'static str,
    url: &'static str,
    size: u64,
    sha256: &'static str,
}

/// Each download is pinned to one revision, so the checksum keeps matching.
const MODELS: [Model; 2] = [
    Model {
        lang: "fa",
        file: "ggml-nava-q5_0.bin",
        url: "https://huggingface.co/Nimruz/Nava-ggml/resolve/b4cc11c89fe8ec82619c8b4f97d1ea60c40ae6aa/ggml-nava-q5_0.bin",
        size: 574_041_195,
        sha256: "e788c333480c50fbde2e4c7c145a46f90fed6e055892c9d81582a6d11af84b0f",
    },
    Model {
        lang: "en",
        file: "ggml-small.en-q5_1.bin",
        url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-small.en-q5_1.bin",
        size: 190_098_681,
        sha256: "bfdff4894dcb76bbf647d56263ea2a96645423f1669176f4844a1bf8e478ad30",
    },
];

/// Whisper returns nothing for audio shorter than a second.
const MIN_SAMPLES: usize = 17_600;
const MAX_SAMPLES: usize = 16_000 * 30;

#[derive(Serialize)]
pub struct Status {
    lang: &'static str,
    size: u64,
    received: u64,
    state: &'static str,
}

#[derive(Default)]
struct Job {
    child: Option<Child>,
    cancelled: bool,
}

pub struct Voice {
    dir: PathBuf,
    jobs: Mutex<HashMap<&'static str, Job>>,
    loaded: Arc<Mutex<Option<(&'static str, WhisperContext)>>>,
}

fn model(lang: &str) -> ResultS<&'static Model> {
    MODELS
        .iter()
        .find(|m| m.lang == lang)
        .ok_or_else(|| "Unknown language".into())
}

fn part(path: &Path) -> PathBuf {
    path.with_extension("part")
}

fn length(path: &Path) -> u64 {
    fs::metadata(path).map_or(0, |m| m.len())
}

fn checksum(path: &Path) -> ResultS<String> {
    let mut file = fs::File::open(path).map_err(err)?;
    let mut hash = Sha256::new();
    let mut buffer = vec![0; 1 << 20];

    loop {
        let read = file.read(&mut buffer).map_err(err)?;

        if read == 0 {
            break;
        }

        hash.update(&buffer[..read]);
    }

    Ok(hash.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

/// Puts a finished download in place, or throws it away when it is not the expected file.
fn finish(part: &Path, dest: &Path, sha256: &str) -> ResultS<()> {
    if checksum(part)? != sha256 {
        let _ = fs::remove_file(part);
        return Err("checksum".into());
    }

    fs::rename(part, dest).map_err(err)
}

/// How much of Whisper's 30 second window to process, in 20 ms steps; 0 means all of it.
/// Cutting it to the speech makes English several times faster with the same text. Nava keeps
/// the full window, as its accuracy with a shorter one has not been checked on Persian.
fn window(lang: &str, samples: usize) -> i32 {
    let steps = (samples / 320 + 128).max(512);

    if lang == "en" && steps < 1500 {
        steps as i32
    } else {
        0
    }
}

fn samples(bytes: &[u8]) -> ResultS<Vec<f32>> {
    if bytes.len() % 4 != 0 || bytes.len() / 4 > MAX_SAMPLES {
        return Err("Bad audio".into());
    }

    let mut audio: Vec<f32> = bytes
        .chunks_exact(4)
        .map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]]))
        .collect();

    audio.resize(audio.len().max(MIN_SAMPLES), 0.0);

    Ok(audio)
}

/// Loads the Vulkan library before the engine asks for it: the computer's own, or the copy shipped
/// with Yad. Without either the engine cannot be called at all.
#[cfg(windows)]
fn load_vulkan() -> ResultS<()> {
    use std::os::windows::ffi::OsStrExt;

    #[link(name = "kernel32")]
    extern "system" {
        fn LoadLibraryW(name: *const u16) -> *mut std::ffi::c_void;
    }

    let load = |path: &Path| {
        let name: Vec<u16> = path.as_os_str().encode_wide().chain([0]).collect();

        // SAFETY: the name is a NUL-terminated UTF-16 string that outlives the call.
        !unsafe { LoadLibraryW(name.as_ptr()) }.is_null()
    };

    let bundled = std::env::current_exe()
        .map_err(err)?
        .with_file_name("redist")
        .join("vulkan-1.dll");

    if load(Path::new("vulkan-1.dll")) || load(&bundled) {
        Ok(())
    } else {
        Err("The Vulkan library could not be loaded".into())
    }
}

#[cfg(not(windows))]
fn load_vulkan() -> ResultS<()> {
    Ok(())
}

/// The graphics card when it works, otherwise the processor.
fn open_model(file: &str) -> ResultS<WhisperContext> {
    load_vulkan()?;

    WhisperContext::new_with_params(file, WhisperContextParameters::default()).or_else(|_| {
        let mut params = WhisperContextParameters::default();
        params.use_gpu(false);

        WhisperContext::new_with_params(file, params).map_err(err)
    })
}

fn recognise(context: &WhisperContext, lang: &str, audio: &[f32]) -> ResultS<String> {
    let threads = std::thread::available_parallelism().map_or(4, |n| n.get() / 2);
    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    params.set_language(Some(lang));
    params.set_n_threads(threads.clamp(1, 8) as i32);
    params.set_no_timestamps(true);
    params.set_no_context(true);
    params.set_audio_ctx(window(lang, audio.len()));
    params.set_suppress_blank(true);
    params.set_suppress_nst(true);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_special(false);
    params.set_print_timestamps(false);

    let mut state = context.create_state().map_err(err)?;
    state.full(params, audio).map_err(err)?;

    let mut text = String::new();

    for i in 0..state.full_n_segments() {
        if let Some(segment) = state.get_segment(i) {
            text.push_str(&segment.to_str_lossy().map_err(err)?);
        }
    }

    Ok(text.trim().to_owned())
}

impl Voice {
    pub fn new(dir: PathBuf) -> Self {
        Self {
            dir,
            jobs: Mutex::default(),
            loaded: Arc::default(),
        }
    }

    fn path(&self, model: &Model) -> PathBuf {
        self.dir.join(model.file)
    }

    fn status(&self) -> ResultS<Vec<Status>> {
        let jobs = self.jobs.lock().map_err(err)?;

        Ok(MODELS
            .iter()
            .map(|m| {
                let path = self.path(m);
                let ready = length(&path) == m.size;
                let received = if ready { m.size } else { length(&part(&path)) };

                let state = if ready {
                    "ready"
                } else if jobs.contains_key(m.lang) {
                    "downloading"
                } else if received > 0 {
                    "partial"
                } else {
                    "none"
                };

                Status {
                    lang: m.lang,
                    size: m.size,
                    received,
                    state,
                }
            })
            .collect())
    }

    /// Resumes a partial file. Runs until curl ends, so call it off the main thread.
    fn fetch(&self, model: &'static Model) -> ResultS<()> {
        let dest = self.path(model);
        let part = part(&dest);
        fs::create_dir_all(&self.dir).map_err(err)?;

        if length(&part) > model.size {
            fs::remove_file(&part).map_err(err)?;
        }

        let mut failures = 0;

        while length(&part) < model.size {
            let before = length(&part);

            if !self.transfer(model, &part)? {
                // Attempts that moved the file forward do not count against the connection.
                failures = if length(&part) > before {
                    0
                } else {
                    failures + 1
                };

                if failures == 3 {
                    return Err("network".into());
                }

                std::thread::sleep(std::time::Duration::from_secs(1));
            }
        }

        finish(&part, &dest, model.sha256)
    }

    /// One curl run from where the partial file ends. The bytes pass through Yad, so if Yad dies
    /// curl loses its pipe and stops, and can never write beside a later download.
    fn transfer(&self, model: &'static Model, part: &Path) -> ResultS<bool> {
        let mut child = curl_program()?
            .args(["-q", "-g", "-sS", "-L", "--fail"])
            // Give up on a connection that has stopped delivering, instead of waiting forever.
            .args(["--connect-timeout", "20"])
            .args(["--speed-limit", "1000", "--speed-time", "30"])
            .args(["-C", &length(part).to_string()])
            .args(["--url", model.url])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(err)?;

        let mut stream = child.stdout.take().ok_or("network")?;

        match self.jobs.lock().map_err(err)?.get_mut(model.lang) {
            Some(job) if !job.cancelled => job.child = Some(child),
            _ => {
                let _ = child.kill();
                return Err("cancelled".into());
            }
        }

        let mut file = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(part)
            .map_err(err)?;
        let copied = std::io::copy(&mut stream, &mut file);
        let mut jobs = self.jobs.lock().map_err(err)?;
        let job = jobs.get_mut(model.lang).ok_or("cancelled")?;

        if job.cancelled {
            return Err("cancelled".into());
        }

        let mut child = job.child.take().ok_or("cancelled")?;
        drop(jobs);

        if let Err(e) = copied {
            let _ = child.kill();
            return Err(err(e));
        }

        Ok(child.wait().map_err(err)?.success())
    }

    fn download(&self, model: &'static Model) -> ResultS<()> {
        {
            let mut jobs = self.jobs.lock().map_err(err)?;

            if jobs.contains_key(model.lang) {
                return Err("busy".into());
            }

            jobs.insert(model.lang, Job::default());
        }

        let done = self.fetch(model);
        self.jobs.lock().map_err(err)?.remove(model.lang);

        done
    }

    fn cancel(job: &mut Job) {
        job.cancelled = true;

        if let Some(child) = job.child.as_mut() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }

    /// Downloads must not outlive the app, or two could write one file after a restart.
    pub fn stop_all(&self) {
        if let Ok(mut jobs) = self.jobs.lock() {
            jobs.values_mut().for_each(Self::cancel);
        }
    }
}

#[tauri::command]
pub fn voice_models(voice: State<'_, Arc<Voice>>) -> ResultS<Vec<Status>> {
    voice.status()
}

#[tauri::command]
pub async fn voice_download(voice: State<'_, Arc<Voice>>, lang: String) -> ResultS<()> {
    let model = model(&lang)?;
    let voice = voice.inner().clone();

    tauri::async_runtime::spawn_blocking(move || voice.download(model))
        .await
        .map_err(err)?
}

#[tauri::command]
pub fn voice_cancel(voice: State<'_, Arc<Voice>>, lang: String) -> ResultS<()> {
    if let Some(job) = voice.jobs.lock().map_err(err)?.get_mut(model(&lang)?.lang) {
        Voice::cancel(job);
    }

    Ok(())
}

#[tauri::command]
pub fn voice_delete(voice: State<'_, Arc<Voice>>, lang: String) -> ResultS<()> {
    let model = model(&lang)?;
    let mut loaded = voice.loaded.lock().map_err(err)?;

    if loaded.as_ref().is_some_and(|(l, _)| *l == model.lang) {
        *loaded = None;
    }

    let path = voice.path(model);

    for file in [part(&path), path] {
        if file.exists() {
            fs::remove_file(file).map_err(err)?;
        }
    }

    Ok(())
}

/// The body is 16 kHz mono audio as little-endian f32; the `lang` header names the language.
#[tauri::command]
pub async fn voice_transcribe(
    voice: State<'_, Arc<Voice>>,
    request: ipc::Request<'_>,
) -> ResultS<String> {
    let ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Bad audio".into());
    };

    let lang = request.headers().get("lang").ok_or("Unknown language")?;
    let model = model(lang.to_str().map_err(err)?)?;
    let audio = samples(bytes)?;
    let path = voice.path(model);
    let loaded = voice.loaded.clone();

    tauri::async_runtime::spawn_blocking(move || {
        // Held while recognising, so pieces come out in order and the model loads once.
        let mut loaded = loaded.lock().map_err(err)?;

        if loaded.as_ref().is_none_or(|(l, _)| *l != model.lang) {
            if length(&path) != model.size {
                return Err("missing".into());
            }

            *loaded = None;
            let file = path.to_str().ok_or("Bad model path")?;
            let context = open_model(file)?;
            *loaded = Some((model.lang, context));
        }

        let (_, context) = loaded.as_ref().ok_or("missing")?;

        recognise(context, model.lang, &audio)
    })
    .await
    .map_err(err)?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_model_is_pinned_and_checked() {
        for m in &MODELS {
            assert_eq!(m.sha256.len(), 64);
            assert!(m.url.ends_with(m.file));
            assert!(!m.url.contains("/resolve/main/"));
        }

        assert!(model("fa").is_ok() && model("de").is_err());
    }

    #[test]
    fn a_download_is_used_only_when_its_checksum_matches() {
        let dest = std::env::temp_dir().join(format!("yad-voice-{}.bin", std::process::id()));
        fs::write(part(&dest), b"abc").unwrap();
        assert_eq!(finish(&part(&dest), &dest, "00").unwrap_err(), "checksum");
        assert!(!part(&dest).exists() && !dest.exists());

        fs::write(part(&dest), b"abc").unwrap();
        let abc = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        finish(&part(&dest), &dest, abc).unwrap();
        assert_eq!(fs::read(&dest).unwrap(), b"abc");
        fs::remove_file(dest).unwrap();
    }

    #[test]
    fn short_audio_is_padded_and_bad_audio_refused() {
        assert_eq!(samples(&1.0f32.to_le_bytes()).unwrap().len(), MIN_SAMPLES);
        assert!(samples(&[0, 0, 0]).is_err());
        assert!(samples(&vec![0; (MAX_SAMPLES + 1) * 4]).is_err());
    }

    #[test]
    fn a_partial_download_is_continued_not_started_again() {
        let dir = std::env::temp_dir().join(format!("yad-fetch-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("source"), b"abc").unwrap();
        fs::write(dir.join("model.part"), b"a").unwrap();

        let path = dir.join("source").display().to_string().replace('\\', "/");
        let model: &'static Model = Box::leak(Box::new(Model {
            lang: "xx",
            file: "model.bin",
            url: Box::leak(format!("file:///{}", path.trim_start_matches('/')).into_boxed_str()),
            size: 3,
            sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        }));

        Voice::new(dir.clone()).download(model).unwrap();

        assert_eq!(fs::read(dir.join("model.bin")).unwrap(), b"abc");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn only_english_is_recognised_in_a_shorter_window() {
        assert_eq!(window("en", 16_000), 512);
        assert_eq!(window("en", 16_000 * 12), 728);
        assert_eq!(window("en", 16_000 * 30), 0);
        assert_eq!(window("fa", 16_000), 0);
    }

    /// Manual: YAD_MODELS=<folder> YAD_WAV=<16 kHz mono 16-bit file>.
    #[test]
    #[ignore]
    fn measure_delay() {
        let dir = PathBuf::from(std::env::var("YAD_MODELS").unwrap());
        let wav = fs::read(std::env::var("YAD_WAV").unwrap()).unwrap();
        let audio: Vec<f32> = wav[44..]
            .chunks_exact(2)
            .map(|b| f32::from(i16::from_le_bytes([b[0], b[1]])) / 32768.0)
            .collect();

        for m in &MODELS {
            let started = std::time::Instant::now();
            let file = dir.join(m.file);
            let context = open_model(file.to_str().unwrap()).unwrap();
            println!("{}: loaded in {:?}", m.lang, started.elapsed());

            let started = std::time::Instant::now();
            let text = recognise(&context, m.lang, &audio).unwrap();
            println!(
                "{}: {:.1}s of audio in {:?}: {text}",
                m.lang,
                audio.len() as f32 / 16000.0,
                started.elapsed()
            );
        }
    }
}
