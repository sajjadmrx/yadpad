# Voice typing

Speak, and the words appear at the cursor. Persian and English, recognised on this computer.

## Approaches

- **whisper.cpp, built into the app (chosen).** Persian uses the model asked for, Nava; one engine covers both languages. Text arrives after each pause, and may lag on a CPU.
- **sherpa-onnx with Nava Nano.** Live words and a 73 MB download, but a different, smaller Persian model.
- **The `transformers` repo as published.** Needs Python shipped inside Yad.

## Behaviour

- A microphone button in the bottom toolbar. Click to start, click to stop.
- Nothing is downloaded on its own. With no model for the chosen language, the button opens Settings → Voice.
- Settings → Voice lists each language with its size and a Download button, progress, Cancel and Delete.
- The spoken language follows the app's language (Persian when it is Persian, otherwise English) and can be changed there.
- Text is inserted at the cursor after each pause, and `Ctrl+Z` undoes it.
- Audio never leaves the computer and is not stored.

## While speaking

The words appear in the note itself, where they will land. They are drawn on a copy of the text laid over the field (`ui/voice-ghost.js`), so the note, its undo history and the saved state change only when a phrase ends. Words that two readings agree on take the text colour; the rest stay dim. The caret grows with the voice.

- The piece being spoken is recognised again every 0.6 s of new audio, and is written once, at the pause.
- A phrase lands where the caret was when it began. Typing, or fixing a word elsewhere, does not move it or lose the person's caret. If the note is no longer on screen, the words still go into it.
- `Ctrl+Z` drops the words that have not landed yet, and after that undoes phrases one at a time. `Esc`, the microphone or Stop ends dictation and keeps the words. Once stopped, the same button cancels what is still being written.
- A bar beside the toolbar (above it when there is no room) shows the level and one sentence: getting ready, listening, first words will be late, no sound heard, writing.
- Speech is recorded while the engine gets ready and recognised afterwards. Until then three dots stand at the caret.
- When a preview takes more than 1.5 s there are no more previews: the bar says words come after a pause, and the dots mark where. Previews return once a recognition is quick again.

## Punctuation

The Persian model was trained without punctuation, so marks are said aloud (`ui/voice-marks.js`). «نقطه» and "period" are also ordinary words and count only where the person paused. «کلمه‌ی» or "the word" writes the name, Ctrl+Z turns a mark back into the words, and a switch in voice settings turns it all off.

After dictation the bar offers punctuation from the assistant. The result is refused if any word differs.

## Models

| Language | File | Source | Size |
|---|---|---|---|
| Persian | `ggml-nava-q5_0.bin` | `Nimruz/Nava-ggml` (MIT) | 574 MB |
| English | `ggml-small.en-q5_1.bin` | `ggerganov/whisper.cpp` | 190 MB |

Each download is pinned to one revision and checked against its SHA-256. It is written to a partial file first, so an interrupted download is resumed and never loaded.

## Parts

- `src-tauri/src/voice.rs`: model list, download through the system `curl` (as the AI chat already does), delete, transcribe with `whisper-rs`.
- `ui/voice-ghost.js`: the words in the note while they are still being recognised.
- `ui/voice.js`: microphone at 16 kHz mono, cutting speech at pauses (never over 12 seconds), inserting the text, the Settings page.
- Each piece is transcribed with the language set and timestamps off, as the Nava model card asks.

## Build requirement

`whisper-rs` needs `libclang` to build on Windows: the bindings shipped with the crate are laid out for Linux. It is needed only to build, not to run Yad.

## Graphics card

Recognition runs on the graphics card through Vulkan, and on the processor when there is none. `vulkan-1.dll` is loaded only when voice typing needs it, from Windows or else from the copy in `redist/`, so Yad starts on any computer. Pressing the microphone first recognises a moment of silence, because the first run after a driver update takes many seconds.

On an RTX 3060 Ti, 6.8 s of audio takes 0.5 s in Persian and 0.24 s in English.

Building needs Vulkan SDK 1.4.321.1. The shader compiler in 1.4.370.0 rejects some of the engine's shaders.

## Measured on an i7-12700K, CPU only

6.8 s of audio: English 2.2 s, Persian 10.3 s. A recognition costs about the same for a short piece as a long one, so pieces that are waiting are joined into one request.

The Rust `cmake` crate drops `/O2` under MSVC, which made this about 8 times slower. `.cargo/whisper.cmake` restores it.
