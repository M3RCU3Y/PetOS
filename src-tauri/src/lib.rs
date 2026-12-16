use serde::{Deserialize, Serialize};
use std::{
    fs::{self, OpenOptions},
    io::Write,
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, LogicalSize, Manager, Monitor, PhysicalPosition, PhysicalSize,
    WebviewWindow,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

fn append_log_line(line: &str) {
    let dir = std::env::temp_dir().join("petos-logs");
    let _ = fs::create_dir_all(&dir);
    if let Ok(mut f) = OpenOptions::new()
        .create(true)
        .append(true)
        .open(dir.join("petos.log"))
    {
        let _ = writeln!(f, "{}", line);
    }
}

#[tauri::command]
fn log_event(level: String, message: String) {
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    append_log_line(&format!(
        "[{stamp}] {level}: {}",
        message.chars().take(240).collect::<String>()
    ));
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Mode {
    #[default]
    Room,
    Overlay,
    Interact,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Eq, PartialEq)]
struct Rect {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
}

impl Rect {
    fn work(m: &Monitor) -> Self {
        let a = m.work_area();
        Self {
            x: a.position.x,
            y: a.position.y,
            width: a.size.width,
            height: a.size.height,
        }
    }
    fn screen(m: &Monitor) -> Self {
        Self {
            x: m.position().x,
            y: m.position().y,
            width: m.size().width,
            height: m.size().height,
        }
    }
    fn position(self) -> PhysicalPosition<i32> {
        PhysicalPosition::new(self.x, self.y)
    }
    fn size(self) -> PhysicalSize<u32> {
        PhysicalSize::new(self.width, self.height)
    }
    fn contains(self, x: i32, y: i32) -> bool {
        x >= self.x
            && y >= self.y
            && x < self.x + self.width as i32
            && y < self.y + self.height as i32
    }
    fn covered_by(self, r: Rect) -> bool {
        r.x <= self.x + 1
            && r.y <= self.y + 1
            && r.x + r.width as i32 >= self.x + self.width as i32 - 1
            && r.y + r.height as i32 >= self.y + self.height as i32 - 1
    }
}

#[derive(Default)]
struct Desktop {
    mode: Mode,
    monitor: Option<Monitor>,
    room: Option<Rect>,
    layout_check: Option<Instant>,
    release_at: Option<Instant>,
}
type State = Mutex<Desktop>;
type Result<T> = std::result::Result<T, String>;
fn err(e: tauri::Error) -> String {
    e.to_string()
}
fn main_window(app: &AppHandle) -> Result<WebviewWindow> {
    app.get_webview_window("main")
        .ok_or_else(|| "PetOS window is unavailable".to_owned())
}

// Only our window moves. Remember the chosen display by its local name
// during this session. A disconnected display falls back to the primary.
fn display(w: &WebviewWindow, desk: &Desktop, next: bool) -> Result<Monitor> {
    let mut choices = w.available_monitors().map_err(err)?;
    choices.sort_by_key(|m| (m.position().x, m.position().y));
    if choices.is_empty() {
        return Err("No display available".into());
    }
    let current = if desk.mode == Mode::Room {
        w.current_monitor().map_err(err)?
    } else {
        desk.monitor.clone()
    };
    if let Some(i) = choices.iter().position(|m| {
        current.as_ref().is_some_and(|c| {
            c.name().is_some() && c.name() == m.name()
                || c.name().is_none() && c.position() == m.position()
        })
    }) {
        return Ok(choices[(i + usize::from(next)) % choices.len()].clone());
    }
    Ok(w.primary_monitor()
        .map_err(err)?
        .unwrap_or_else(|| choices[0].clone()))
}

fn fit(w: &WebviewWindow, m: &Monitor) -> Result<()> {
    let area = Rect::work(m);
    // Moving between DPIs can trigger WM_DPICHANGED. Size in physical
    // pixels after the move, then recheck against the OS on a slow timer.
    if w.outer_position().map_err(err)? != area.position() {
        w.set_position(area.position()).map_err(err)?;
    }
    if w.inner_size().map_err(err)? != area.size() {
        w.set_size(area.size()).map_err(err)?;
    }
    Ok(())
}

fn place_room(w: &WebviewWindow, monitor: &Monitor, saved: Option<Rect>) -> Result<()> {
    let area = Rect::work(monitor);
    let s = monitor.scale_factor();
    let width = saved
        .map_or((1180. * s) as u32, |r| r.width)
        .min((area.width as f64 * 0.95) as u32);
    let height = saved
        .map_or((790. * s) as u32, |r| r.height)
        .min((area.height as f64 * 0.88) as u32);
    let center = PhysicalPosition::new(
        area.x + ((area.width - width) / 2) as i32,
        area.y + ((area.height - height) / 3) as i32,
    );
    let pos = saved
        .filter(|r| {
            area.contains(r.x + 40, r.y + 16) && area.contains(r.x + width as i32 - 40, r.y + 16)
        })
        .map_or(center, Rect::position);
    w.set_position(pos).map_err(err)?;
    w.set_size(PhysicalSize::new(width.max(1), height.max(1)))
        .map_err(err)?;
    w.set_min_size(Some(LogicalSize::new(360., 320.)))
        .map_err(err)
}

fn set_window_mode(w: &WebviewWindow, desk: &mut Desktop, mode: Mode, next: bool) -> Result<()> {
    let old = desk.mode;
    let requested = display(w, desk, next)?;
    // Never enlarge a window that is still intercepting clicks. In
    // particular, a failed transition must leave Windows usable.
    if mode != Mode::Room {
        w.set_ignore_cursor_events(true).map_err(err)?;
        if old == Mode::Room {
            if w.is_minimized().map_err(err)? {
                w.unminimize().map_err(err)?;
            }
            if w.is_maximized().map_err(err)? {
                w.unmaximize().map_err(err)?;
            }
            let pos = w.outer_position().map_err(err)?;
            let size = w.inner_size().map_err(err)?;
            desk.room = Some(Rect {
                x: pos.x,
                y: pos.y,
                width: size.width,
                height: size.height,
            });
            w.set_min_size(None::<LogicalSize<f64>>).map_err(err)?;
            w.set_decorations(false).map_err(err)?;
            w.set_resizable(false).map_err(err)?;
            w.set_shadow(false).map_err(err)?;
            w.set_skip_taskbar(true).map_err(err)?;
        }
        w.set_focusable(mode == Mode::Interact).map_err(err)?;
        fit(w, &requested)?;
        w.set_always_on_top(true).map_err(err)?;
    } else {
        w.set_always_on_top(false).map_err(err)?;
        w.set_focusable(true).map_err(err)?;
        w.set_skip_taskbar(false).map_err(err)?;
        w.set_decorations(true).map_err(err)?;
        w.set_shadow(true).map_err(err)?;
        w.set_resizable(true).map_err(err)?;
        if old != Mode::Room || desk.monitor.is_none() {
            place_room(w, &requested, desk.room)?;
        }
        if w.is_minimized().map_err(err)? {
            w.unminimize().map_err(err)?;
        }
    }
    w.show().map_err(err)?;
    if mode != Mode::Overlay {
        w.set_ignore_cursor_events(false).map_err(err)?;
        w.set_focus().map_err(err)?;
    }
    desk.mode = mode;
    desk.monitor = Some(requested);
    desk.layout_check = Some(Instant::now());
    desk.release_at = (mode == Mode::Interact).then(|| Instant::now() + Duration::from_secs(30));
    Ok(())
}

#[tauri::command]
fn set_desktop_mode(app: AppHandle, mode: Mode, next: bool) -> Result<()> {
    let w = main_window(&app)?;
    let state = app.state::<State>();
    let mut desk = state.lock().map_err(|_| "Desktop state unavailable")?;
    if let Err(reason) = set_window_mode(&w, &mut desk, mode, next) {
        // A tray action can still surface the window after a display change.
        let _ = w.set_ignore_cursor_events(true);
        let _ = w.set_always_on_top(false);
        let _ = w.hide();
        desk.mode = Mode::Overlay;
        desk.release_at = None;
        append_log_line(&format!("Display change: {reason}"));
        return Err(reason);
    }
    Ok(())
}

#[derive(Serialize)]
struct Snapshot {
    area: Rect,
    scale: f64,
    cursor: Option<(f64, f64)>,
    ledge: Option<Rect>,
    fullscreen: bool,
}

#[tauri::command]
fn get_desktop_snapshot(app: AppHandle, ledges: bool, follow: bool) -> Result<Snapshot> {
    let w = main_window(&app)?;
    let state = app.state::<State>();
    let mut desk = state.lock().map_err(|_| "Desktop state unavailable")?;
    if desk.mode == Mode::Room {
        return Err("Room mode uses its own geometry".into());
    }
    if desk
        .layout_check
        .is_none_or(|at| at.elapsed() >= Duration::from_millis(1500))
    {
        let selected = display(&w, &desk, false)?;
        fit(&w, &selected)?;
        desk.monitor = Some(selected);
        desk.layout_check = Some(Instant::now());
    }
    let monitor = desk.monitor.as_ref().ok_or("No selected display")?;
    let area = Rect::work(monitor);
    let passive = desk.mode == Mode::Overlay;
    let cursor = if follow && passive {
        w.cursor_position()
            .ok()
            .filter(|p| area.contains(p.x as i32, p.y as i32))
            .map(|p| (p.x, p.y))
    } else {
        None
    };
    // One foreground rectangle only. Suppress full-screen interruptions.
    // Never request window text, process names, pixels or input state.
    let foreground = if passive {
        platform::foreground_rect()
    } else {
        None
    };
    let fullscreen = foreground.is_some_and(|f| Rect::screen(monitor).covered_by(f));
    let ledge = foreground.filter(|r| {
        ledges
            && !fullscreen
            && r.width >= 120
            && r.height >= 80
            && r.y >= area.y + (130. * monitor.scale_factor()) as i32
            && r.y < area.y + area.height as i32
            && r.x < area.x + area.width as i32
            && r.x + r.width as i32 > area.x
    });
    Ok(Snapshot {
        area,
        scale: monitor.scale_factor(),
        cursor,
        ledge,
        fullscreen,
    })
}

#[cfg(target_os = "windows")]
mod platform {
    use super::Rect;
    #[repr(C)]
    #[derive(Default)]
    struct WinRect {
        left: i32,
        top: i32,
        right: i32,
        bottom: i32,
    }
    #[link(name = "user32")]
    extern "system" {
        fn GetForegroundWindow() -> isize;
        fn GetWindowRect(h: isize, r: *mut WinRect) -> i32;
        fn IsIconic(h: isize) -> i32;
    }
    pub fn foreground_rect() -> Option<Rect> {
        let mut rect = WinRect::default();
        // SAFETY: GetWindowRect receives a valid writable RECT, used only
        // when successful. The HWND is borrowed and never sent to the UI.
        unsafe {
            let h = GetForegroundWindow();
            if h == 0 || IsIconic(h) != 0 || GetWindowRect(h, &mut rect) == 0 {
                return None;
            }
        }
        Some(Rect {
            x: rect.left,
            y: rect.top,
            width: (rect.right - rect.left).max(0) as u32,
            height: (rect.bottom - rect.top).max(0) as u32,
        })
    }
}
#[cfg(not(target_os = "windows"))]
mod platform {
    pub fn foreground_rect() -> Option<super::Rect> {
        None
    }
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<()> {
    let launcher = app.autolaunch();
    (if enabled {
        launcher.enable()
    } else {
        launcher.disable()
    })
    .map_err(|e| e.to_string())
}
#[tauri::command]
fn get_autostart(app: AppHandle) -> Result<bool> {
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

fn action(app: &AppHandle, name: &str) {
    if let Ok(w) = main_window(app) {
        if name == "hide" || name == "overlay" {
            // Independent escape hatch, even while the webview is busy.
            let _ = w.set_ignore_cursor_events(true);
            if name == "hide" {
                let _ = w.hide();
                let state = app.state::<State>();
                if let Ok(mut desk) = state.lock() {
                    desk.release_at = None;
                    if desk.mode == Mode::Interact {
                        desk.mode = Mode::Overlay;
                    }
                };
            }
        }
        if name == "room" {
            let _ = w.show();
            let _ = w.unminimize();
        }
        let _ = w.emit("petos://action", name);
    }
}

pub fn run() {
    std::panic::set_hook(Box::new(|info| append_log_line(&format!("PANIC: {info}"))));
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            action(app, "room")
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_sql::Builder::default().build())
        .manage(State::default())
        .invoke_handler(tauri::generate_handler![
            get_desktop_snapshot,
            set_desktop_mode,
            set_autostart,
            get_autostart,
            log_event
        ])
        .setup(|app| {
            let menu = Menu::new(app)?;
            for (id, label) in [
                ("room", "Open pet room"),
                ("overlay", "Desktop pets · click through"),
                ("interact", "Interact for 30 seconds"),
                ("next", "Move pets to next display"),
                ("mute", "Mute / unmute sounds"),
                ("hide", "Hide pets"),
                ("quit", "Quit PetOS"),
            ] {
                menu.append(&MenuItem::with_id(app, id, label, true, None::<&str>)?)?;
            }
            let mut tray = TrayIconBuilder::new()
                .menu(&menu)
                .show_menu_on_left_click(true)
                .tooltip("PetOS · Open the room or manage desktop pets");
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.on_menu_event(|app, event| match event.id().as_ref() {
                "quit" => app.exit(0),
                id => action(app, id),
            })
            .build(app)?;
            // The safety deadline also works if the webview is blocked.
            let handle = app.handle().clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(Duration::from_millis(500));
                let state = handle.state::<State>();
                let release = if let Ok(mut desk) = state.lock() {
                    let due = desk.release_at.is_some_and(|time| time <= Instant::now());
                    if due {
                        desk.release_at = None;
                        desk.mode = Mode::Overlay;
                    }
                    due
                } else {
                    true
                };
                if release {
                    let app = handle.clone();
                    if handle
                        .run_on_main_thread(move || {
                            let state = app.state::<State>();
                            if state.lock().is_ok_and(|desk| desk.mode == Mode::Overlay) {
                                action(&app, "overlay");
                            }
                        })
                        .is_err()
                    {
                        break;
                    }
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Could not start PetOS");
}
