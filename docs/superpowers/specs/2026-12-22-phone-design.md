# Yadpad on phones

## Goal

Every part of the app is comfortable on a phone. The desktop app looks and behaves as it does today.

Assumed target: an Android app. iOS needs a Mac to build, so it is out of scope for now.

## Where it stands (375 × 812)

- The page is wider than the screen and the writing toolbar (410 px) does not fit.
- Window buttons (minimise, maximise, close) still show.
- Settings keeps two columns, so its content is crushed.
- The post composer's network list runs off the side.
- The assistant panel leaves a useless sliver of the note beside it.
- Menus and hints name keyboard shortcuts.

## Approaches

| Way | Gets | Costs |
|---|---|---|
| Phone rules inside the same UI (picked) | One code base, every feature arrives on both | Care is needed so desktop does not change |
| A separate phone UI | Free to design from scratch | Every feature is built twice |
| Web page only, no app | No Android work | Notes, AI, keys and voice depend on the app's Rust side |

## Phases

Each phase is checked and merged on its own. Phone rules apply to narrow or touch screens only.

1. **Frame:** fit the screen and safe areas, no sideways scroll, no window buttons, a top bar with the note's title and the notes list instead of a tab strip, the toolbar at the bottom and above the keyboard.
2. **Writing:** touch targets of at least 44 px, the `/` list, blocks, tables, selection tools beside Android's own menu, emoji, find and replace, voice bar. Nothing that needs hover, right click or a keyboard.
3. **Screens:** settings as list then page, notes list, assistant, post composer and dialogs as full screen sheets. The back button closes the top one. Side by side is hidden.
4. **Android build:** replace the system `curl` calls, add key storage for Android (none today), leave out desktop-only plugins, open and save files through Android's picker, produce an APK.
5. **Phone extras:** share a post or note to other apps, voice typing with a smaller model on the processor, speed and battery, a pass on a real phone.

## Known limits

- Notes on the phone and on the computer are separate. Syncing them is its own project.
- Voice typing may be too slow on a phone. If so, phase 5 reports it rather than shipping it.

## Checking

Phases 1 to 3 are checked in the browser at 360 and 412 px, and on the Android emulator from phase 4.
