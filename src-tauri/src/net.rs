//! Calls to the AI services. A computer uses its own curl, which follows the system's proxy and
//! certificates. A phone has none, so it uses a library.
use crate::{err, ResultS};
use std::io::Read;

type Headers = [(&'static str, String)];

/// A streaming answer. `finish` returns what went wrong, if the request failed.
pub struct Reply {
    pub body: Box<dyn Read + Send>,
    pub finish: Box<dyn FnOnce() -> Option<String> + Send>,
}

/// A file arriving in pieces. `finish` says whether the server delivered all it promised.
pub struct Download {
    pub body: Box<dyn Read + Send>,
    pub stop: Stop,
    pub finish: Box<dyn FnOnce() -> bool + Send>,
}

#[cfg(not(target_os = "android"))]
mod transport {
    use super::*;
    use serde_json::json;
    use std::{
        io::Write,
        process::{Child, Command, Stdio},
        sync::{Arc, Mutex},
    };

    #[derive(Clone)]
    pub struct Stop(Arc<Mutex<Child>>);

    impl Stop {
        pub fn stop(&self) {
            if let Ok(mut child) = self.0.lock() {
                let _ = child.kill();
            }
        }

        /// A killed curl closes its output, so there is nothing to check between lines.
        pub fn stopped(&self) -> bool {
            false
        }
    }

    /// The system's curl, without a console window.
    fn curl_program() -> ResultS<Command> {
        #[cfg(windows)]
        let mut cmd = Command::new(
            std::path::PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows")?)
                .join("System32/curl.exe"),
        );
        #[cfg(not(windows))]
        let cmd = Command::new("curl");

        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }

        Ok(cmd)
    }

    /// Starts curl with the secrets on stdin, so they never show up in the process list.
    fn curl(url: &str, headers: &Headers, body: Option<String>, stream: bool) -> ResultS<Child> {
        let mut config = String::new();

        for (name, value) in headers {
            config.push_str(&format!("header = \"{name}: {value}\"\n"));
        }

        if let Some(body) = body {
            config.push_str(&format!(
                "header = \"Content-Type: application/json\"\ndata = {}\n",
                json!(body)
            ))
        }

        let mut args = vec!["-q", "-g", "-sS", "--max-time", "300", "--config", "-"];

        if stream {
            args.push("-N");
        }

        let mut child = curl_program()?
            .args(args)
            .args(["--url", url])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(err)?;

        child
            .stdin
            .take()
            .ok_or("stdin")?
            .write_all(config.as_bytes())
            .map_err(err)?;

        Ok(child)
    }

    /// The whole answer, whatever its status: the caller reads the service's error from it.
    pub fn get(url: &str, headers: &Headers) -> ResultS<String> {
        let out = curl(url, headers, None, false)?
            .wait_with_output()
            .map_err(err)?;

        if !out.status.success() {
            return Err(crate::failure(&String::from_utf8_lossy(&out.stderr)));
        }

        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    }

    pub fn post(url: &str, headers: &Headers, body: String) -> ResultS<(Reply, Stop)> {
        let mut child = curl(url, headers, Some(body), true)?;
        let stdout = child.stdout.take().ok_or("stdout")?;
        let stop = Stop(Arc::new(Mutex::new(child)));
        let child = stop.0.clone();

        let finish = move || {
            let mut child = child.lock().ok()?;
            let status = child.wait().ok()?;
            let mut text = String::new();

            if let Some(mut pipe) = child.stderr.take() {
                let _ = pipe.read_to_string(&mut text);
            }

            (!status.success()).then_some(text)
        };

        let reply = Reply {
            body: Box::new(stdout),
            finish: Box::new(finish),
        };

        Ok((reply, stop))
    }

    /// Fetches `url` from byte `from` on.
    pub fn download(url: &str, from: u64) -> ResultS<Download> {
        let mut child = curl_program()?
            .args(["-q", "-g", "-sS", "-L", "--fail"])
            // Give up on a connection that has stopped delivering, instead of waiting forever.
            .args(["--connect-timeout", "20"])
            .args(["--speed-limit", "1000", "--speed-time", "30"])
            .args(["-C", &from.to_string()])
            .args(["--url", url])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(err)?;

        let stdout = child.stdout.take().ok_or("network")?;
        let stop = Stop(Arc::new(Mutex::new(child)));
        let child = stop.0.clone();
        let finish = move || {
            child
                .lock()
                .ok()
                .and_then(|mut child| child.wait().ok())
                .is_some_and(|status| status.success())
        };

        Ok(Download {
            body: Box::new(stdout),
            stop,
            finish: Box::new(finish),
        })
    }
}

#[cfg(target_os = "android")]
mod transport {
    use super::*;
    use std::{
        sync::{
            atomic::{AtomicBool, Ordering},
            Arc,
        },
        time::Duration,
    };

    #[derive(Clone, Default)]
    pub struct Stop(Arc<AtomicBool>);

    impl Stop {
        pub fn stop(&self) {
            self.0.store(true, Ordering::Relaxed);
        }

        pub fn stopped(&self) -> bool {
            self.0.load(Ordering::Relaxed)
        }
    }

    /// An error status is an answer too: the service says what was wrong in the body.
    fn agent() -> ureq::Agent {
        ureq::Agent::config_builder()
            .timeout_global(Some(Duration::from_secs(300)))
            .http_status_as_error(false)
            .build()
            .into()
    }

    pub fn get(url: &str, headers: &Headers) -> ResultS<String> {
        let mut request = agent().get(url);

        for (name, value) in headers {
            request = request.header(*name, value);
        }

        request
            .call()
            .map_err(err)?
            .body_mut()
            .read_to_string()
            .map_err(err)
    }

    pub fn post(url: &str, headers: &Headers, body: String) -> ResultS<(Reply, Stop)> {
        let mut request = agent().post(url).header("Content-Type", "application/json");

        for (name, value) in headers {
            request = request.header(*name, value);
        }

        let response = request.send(body).map_err(err)?;
        let status = response.status();
        let mut reader = response.into_body().into_reader();

        if !status.is_success() {
            let mut text = String::new();
            let _ = reader.read_to_string(&mut text);

            return Err(crate::failure(&text));
        }

        let reply = Reply {
            body: Box::new(reader),
            finish: Box::new(|| None),
        };

        Ok((reply, Stop::default()))
    }

    /// Ends the copy as soon as the download is stopped, or stops delivering.
    struct Stoppable<R>(R, Stop);

    impl<R: Read> Read for Stoppable<R> {
        fn read(&mut self, buffer: &mut [u8]) -> std::io::Result<usize> {
            if self.1.stopped() {
                return Err(std::io::Error::other("stopped"));
            }

            self.0.read(buffer)
        }
    }

    pub fn download(url: &str, from: u64) -> ResultS<Download> {
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .timeout_connect(Some(Duration::from_secs(20)))
            .timeout_recv_response(Some(Duration::from_secs(30)))
            .build()
            .into();
        let mut request = agent.get(url);

        if from > 0 {
            request = request.header("Range", format!("bytes={from}-"));
        }

        let response = request.call().map_err(err)?;

        // A server that ignores the range would append the whole file to the half already there.
        if from > 0 && response.status() != 206 {
            return Err("network".into());
        }

        let stop = Stop::default();
        let body = Stoppable(response.into_body().into_reader(), stop.clone());

        Ok(Download {
            body: Box::new(body),
            stop,
            finish: Box::new(|| true),
        })
    }
}

pub use transport::{download, get, post, Stop};
