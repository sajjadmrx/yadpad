//! Reminders on a computer. Windows keeps them itself and shows them with the app closed; macOS and
//! Linux show them while it is open. Android has its own side in Kotlin.
use crate::{err, ResultS};
use serde::Deserialize;
use std::sync::Mutex;
use tauri::{AppHandle, State};

const LINK: &str = "yadpad://note/";

#[derive(Deserialize)]
#[cfg_attr(not(windows), allow(dead_code))]
pub struct Item {
    id: String,
    title: String,
    at: i64,
}

#[derive(Deserialize)]
#[cfg_attr(not(windows), allow(dead_code))]
pub struct Words {
    heading: String,
    snooze: String,
    done: String,
}

/// Notes whose notification was clicked, waiting for the window to open them.
#[derive(Default)]
pub struct Tapped(Mutex<Vec<String>>);

/// The note a notification's link points to. Ids are letters, digits and dashes.
fn note_of(arg: &str) -> Option<&str> {
    let id = arg.strip_prefix(LINK)?.trim_end_matches('/');
    let plain = |c: char| c.is_ascii_alphanumeric() || c == '-';

    (!id.is_empty() && id.len() <= 64 && id.chars().all(plain)).then_some(id)
}

pub fn queue<'a>(tapped: &Tapped, args: impl Iterator<Item = &'a String>) {
    if let Ok(mut list) = tapped.0.lock() {
        list.extend(args.filter_map(|arg| note_of(arg)).map(String::from));
    }
}

#[tauri::command]
pub fn remind_tapped(tapped: State<Tapped>) -> ResultS<Vec<String>> {
    Ok(std::mem::take(&mut *tapped.0.lock().map_err(err)?))
}

/// Replaces everything the system holds with this list.
#[tauri::command]
pub async fn remind_sync(items: Vec<Item>, words: Words) -> ResultS<()> {
    #[cfg(windows)]
    return toast::sync(&items, &words).map_err(err);

    #[cfg(not(windows))]
    {
        let _ = (items, words);
        Ok(())
    }
}

/// A reminder that came due while the app is open.
#[tauri::command]
pub fn remind_show(app: AppHandle, title: String, words: Words) -> ResultS<()> {
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    {
        use tauri_plugin_notification::NotificationExt;

        return app
            .notification()
            .builder()
            .title(words.heading)
            .body(title)
            .show()
            .map_err(err);
    }

    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        let _ = (app, title, words);
        Ok(())
    }
}

#[cfg(windows)]
mod toast {
    use super::{Item, Words, LINK};
    use std::{
        sync::atomic::{AtomicBool, Ordering},
        time::{SystemTime, UNIX_EPOCH},
    };
    use windows::{
        core::{Result, HSTRING},
        Data::Xml::Dom::XmlDocument,
        Foundation::DateTime,
        UI::Notifications::{
            ScheduledToastNotification, ToastNotification, ToastNotificationManager,
        },
    };
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};

    /// Whether Windows has met this app since it was opened.
    static KNOWN: AtomicBool = AtomicBool::new(false);

    /// The name the installer gives the shortcut. Test profiles never touch the real reminders.
    fn app_id() -> &'static str {
        #[cfg(debug_assertions)]
        if std::env::var_os("MAKS_TEST_PROFILE").is_some() {
            return "app.maks.notes.test";
        }

        "app.maks.notes"
    }

    pub(super) fn escape(text: &str) -> String {
        text.chars()
            .filter(|c| !c.is_control())
            .flat_map(|c| match c {
                '&' => "&amp;".chars().collect::<Vec<_>>(),
                '<' => "&lt;".chars().collect(),
                '>' => "&gt;".chars().collect(),
                '"' => "&quot;".chars().collect(),
                '\'' => "&apos;".chars().collect(),
                c => vec![c],
            })
            .collect()
    }

    pub(super) fn body(item: &Item, words: &Words) -> String {
        format!(
            r#"<toast scenario="reminder" activationType="protocol" launch="{LINK}{id}"><visual><binding template="ToastGeneric"><text>{title}</text><text>{heading}</text></binding></visual><actions><input id="wait" type="selection" defaultInput="10"><selection id="10" content="{snooze}"/></input><action activationType="system" arguments="snooze" hint-inputId="wait" content=""/><action activationType="system" arguments="dismiss" content="{done}"/></actions><audio src="ms-winsoundevent:Notification.Reminder"/></toast>"#,
            id = escape(&item.id),
            title = escape(&item.title),
            heading = escape(&words.heading),
            snooze = escape(&words.snooze),
            done = escape(&words.done),
        )
    }

    fn document(xml: &str) -> Result<XmlDocument> {
        let doc = XmlDocument::new()?;
        doc.LoadXml(&HSTRING::from(xml))?;

        Ok(doc)
    }

    /// Milliseconds since 1970 to the 100 ns ticks since 1601 Windows counts in.
    pub(super) fn ticks(at: i64) -> i64 {
        at * 10_000 + 116_444_736_000_000_000
    }

    /// The name and picture on the notification, and what a click on it starts.
    fn register(id: &str) -> std::io::Result<()> {
        let classes = RegKey::predef(HKEY_CURRENT_USER).open_subkey("Software\\Classes")?;
        let exe = std::env::current_exe()?;
        let exe = exe.to_string_lossy();

        let (app, _) = classes.create_subkey(format!("AppUserModelId\\{id}"))?;
        app.set_value("DisplayName", &"Yadpad")?;

        let (link, _) = classes.create_subkey("yadpad")?;
        link.set_value("", &"URL:Yadpad")?;
        link.set_value("URL Protocol", &"")?;

        let (command, _) = classes.create_subkey("yadpad\\shell\\open\\command")?;
        command.set_value("", &format!("\"{exe}\" \"%1\""))
    }

    /// Windows drops the scheduled notifications of an app that has never shown one, without an
    /// error. A notification that never appears on screen is enough.
    fn introduce(id: &HSTRING) -> Result<()> {
        let xml = "<toast><visual><binding template=\"ToastGeneric\"><text>Yadpad</text></binding></visual><audio silent=\"true\"/></toast>";
        let toast = ToastNotification::CreateToastNotification(&document(xml)?)?;
        let tag = HSTRING::from("hello");
        toast.SetTag(&tag)?;
        toast.SetGroup(&tag)?;
        toast.SetSuppressPopup(true)?;
        ToastNotificationManager::CreateToastNotifierWithId(id)?.Show(&toast)?;

        ToastNotificationManager::History()?.RemoveGroupedTagWithId(&tag, &tag, id)
    }

    pub fn sync(items: &[Item], words: &Words) -> std::result::Result<(), String> {
        let name = app_id();
        let id = HSTRING::from(name);

        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|e| e.to_string())?
            .as_millis() as i64;

        if !items.is_empty() {
            register(name).map_err(|e| e.to_string())?;
        }

        schedule(items, words, &id, now).map_err(|e| e.message())
    }

    fn schedule(items: &[Item], words: &Words, id: &HSTRING, now: i64) -> Result<()> {
        let notifier = ToastNotificationManager::CreateToastNotifierWithId(id)?;

        for old in notifier.GetScheduledToastNotifications()? {
            notifier.RemoveFromSchedule(&old)?;
        }

        let coming: Vec<&Item> = items.iter().filter(|item| item.at > now + 1000).collect();

        if !coming.is_empty() && !KNOWN.swap(true, Ordering::Relaxed) {
            introduce(id).inspect_err(|_| KNOWN.store(false, Ordering::Relaxed))?;
        }

        for item in coming {
            let toast = ScheduledToastNotification::CreateScheduledToastNotification(
                &document(&body(item, words))?,
                DateTime {
                    UniversalTime: ticks(item.at),
                },
            )?;
            notifier.AddToSchedule(&toast)?;
        }

        Ok(())
    }
}

#[test]
fn only_a_link_to_a_note_counts_as_a_tap() {
    assert_eq!(note_of("yadpad://note/first"), Some("first"));
    assert_eq!(note_of("yadpad://note/0f3a-22/"), Some("0f3a-22"));
    assert_eq!(note_of("yadpad://note/"), None);
    assert_eq!(note_of("yadpad://note/../../x"), None);
    assert_eq!(note_of("C:\\notes\\a.txt"), None);
}

#[cfg(windows)]
#[test]
fn a_title_cannot_break_out_of_the_notification() {
    let item = Item {
        id: "a".into(),
        title: "<b>\"خرید\" & 'نان'\u{1}</b>".into(),
        at: 0,
    };

    let words = Words {
        heading: "یادآوری".into(),
        snooze: "10".into(),
        done: "ok".into(),
    };

    let doc = windows::Data::Xml::Dom::XmlDocument::new().unwrap();
    doc.LoadXml(&toast::body(&item, &words).into()).unwrap();
    let texts = doc.GetElementsByTagName(&"text".into()).unwrap();

    assert_eq!(
        texts.Item(0).unwrap().InnerText().unwrap().to_string(),
        "<b>\"خرید\" & 'نان'</b>"
    );
    assert_eq!(toast::ticks(0), 116_444_736_000_000_000);
}
