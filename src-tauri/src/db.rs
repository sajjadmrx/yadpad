use std::{
    ffi::{c_char, c_int, c_void, CStr, CString},
    path::Path,
    ptr,
};
type Handle = *mut c_void;
type ResultS<T> = Result<T, String>;
// Android links the copy compiled by this crate, everything else the system's own.
#[cfg(target_os = "android")]
use libsqlite3_sys as _;

#[cfg_attr(windows, link(name = "winsqlite3"))]
#[cfg_attr(not(any(windows, target_os = "android")), link(name = "sqlite3"))]
extern "C" {
    fn sqlite3_open(path: *const c_char, out: *mut Handle) -> c_int;
    fn sqlite3_close(db: Handle) -> c_int;
    fn sqlite3_errmsg(db: Handle) -> *const c_char;
    fn sqlite3_prepare_v2(
        db: Handle,
        sql: *const c_char,
        len: c_int,
        out: *mut Handle,
        tail: *mut *const c_char,
    ) -> c_int;
    fn sqlite3_bind_text(
        stmt: Handle,
        i: c_int,
        s: *const c_char,
        len: c_int,
        destructor: Option<unsafe extern "C" fn(Handle)>,
    ) -> c_int;
    fn sqlite3_step(stmt: Handle) -> c_int;
    fn sqlite3_column_count(stmt: Handle) -> c_int;
    fn sqlite3_column_text(stmt: Handle, i: c_int) -> *const c_char;
    fn sqlite3_finalize(stmt: Handle) -> c_int;
}
pub struct Connection(Handle);
// Exclusive ownership, access serialized by the app mutex. No statement escapes run().
unsafe impl Send for Connection {}
impl Drop for Connection {
    fn drop(&mut self) {
        unsafe {
            sqlite3_close(self.0);
        }
    }
}
struct Statement(Handle);
impl Drop for Statement {
    fn drop(&mut self) {
        unsafe {
            sqlite3_finalize(self.0);
        }
    }
}
impl Connection {
    pub fn open(path: impl AsRef<Path>) -> ResultS<Self> {
        let p = CString::new(path.as_ref().to_str().ok_or("Invalid path")?)
            .map_err(|e| e.to_string())?;
        let mut handle = ptr::null_mut();
        let rc = unsafe { sqlite3_open(p.as_ptr(), &mut handle) };
        if handle.is_null() {
            return Err("Cannot open database".into());
        }
        let c = Self(handle);
        if rc != 0 {
            return Err(c.error());
        }
        Ok(c)
    }
    fn error(&self) -> String {
        unsafe {
            CStr::from_ptr(sqlite3_errmsg(self.0))
                .to_string_lossy()
                .into_owned()
        }
    }
    pub fn run(&self, query: &str, values: &[&str]) -> ResultS<Vec<String>> {
        let sql = CString::new(query).map_err(|e| e.to_string())?;
        let mut s = Statement(ptr::null_mut());
        // Bound strings remain alive until the statement is finalized on return.
        unsafe {
            if sqlite3_prepare_v2(self.0, sql.as_ptr(), -1, &mut s.0, ptr::null_mut()) != 0
                || s.0.is_null()
            {
                return Err(self.error());
            }
            for (i, v) in values.iter().enumerate() {
                let len = i32::try_from(v.len()).map_err(|_| "Value too long")?;
                if sqlite3_bind_text(s.0, i as i32 + 1, v.as_ptr().cast(), len, None) != 0 {
                    return Err(self.error());
                }
            }
            let mut out = vec![];
            loop {
                match sqlite3_step(s.0) {
                    100 => {
                        for i in 0..sqlite3_column_count(s.0) {
                            let p = sqlite3_column_text(s.0, i);
                            if p.is_null() {
                                return Err("Unexpected null column".into());
                            }
                            out.push(
                                CStr::from_ptr(p)
                                    .to_str()
                                    .map_err(|e| e.to_string())?
                                    .to_owned(),
                            );
                        }
                    }
                    101 => return Ok(out),
                    _ => return Err(self.error()),
                }
            }
        }
    }
}
