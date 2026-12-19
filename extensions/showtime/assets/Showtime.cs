// Showtime. Raycast compiles this once with the .NET Framework compiler that ships with Windows,
// so each run starts in a fraction of a second.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;

public class SavedWindow {
  public long hwnd { get; set; }
  public uint pid { get; set; }
  public string app { get; set; }
  public string title { get; set; }
  public int showCmd { get; set; }
  public int[] normal { get; set; }
}

public class State {
  public bool taskbarAutoHide { get; set; }
  public bool iconsVisible { get; set; }
  public List<SavedWindow> minimized { get; set; }
  public List<SavedWindow> windows { get; set; }
}

public static class Program {
  const double Scale = 0.85;
  // Minimizing Raycast would interfere with its own confirmation message
  static readonly string[] NeverMinimize = { "Raycast", "Raycast.UIAccess" };
  static readonly string StateDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "raycast-demo");
  static readonly string StateFile = Path.Combine(StateDir, "state.json");

  [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] struct WINDOWPLACEMENT {
    public int length, flags, showCmd; public POINT minPos, maxPos; public RECT normalPos;
  }
  [StructLayout(LayoutKind.Sequential)] struct MONITORINFO {
    public int cbSize; public RECT rcMonitor, rcWork; public int dwFlags;
  }
  [StructLayout(LayoutKind.Sequential)] struct APPBARDATA {
    public int cbSize; public IntPtr hWnd; public uint uCallbackMessage, uEdge; public RECT rc; public IntPtr lParam;
  }

  delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hWnd, int cmd);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hWnd, uint cmd);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hWnd, uint flags);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hWnd, int index);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder s, int max);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hWnd, StringBuilder s, int max);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
  [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr hWnd, ref WINDOWPLACEMENT p);
  [DllImport("user32.dll")] static extern bool SetWindowPlacement(IntPtr hWnd, ref WINDOWPLACEMENT p);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int w, int h, uint flags);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hWnd, uint flags);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref MONITORINFO info);
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr ctx);
  [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hWnd, int attr, out RECT r, int size);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hWnd, int attr, out int v, int size);
  [DllImport("shell32.dll")] static extern IntPtr SHAppBarMessage(uint msg, ref APPBARDATA data);

  public static int Main(string[] args) {
    // Per-monitor aware v2, so sizes and positions are real pixels on every screen
    try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (Exception) {}
    try {
      Console.WriteLine(args.Length > 0 && args[0] == "exit-demo" ? ExitDemo() : Demo());
      return 0;
    } catch (Exception e) {
      Console.WriteLine(e.Message);
      return 1;
    }
  }

  static string Demo() {
    // Raycast may still hold focus as it closes, so take the frontmost window that isn't Raycast
    var windows = AppWindows().Where(h => !IsIconic(h)).ToList();
    var target = windows.FirstOrDefault(h => !IsRaycast(h));
    if (target == IntPtr.Zero) return "It's showtime, but there's no window to center";

    var state = ReadState();
    bool starting = state == null;
    IntPtr icons = IntPtr.Zero;
    if (starting) {
      icons = DesktopIcons();
      state = new State {
        taskbarAutoHide = TaskbarAutoHide(),
        iconsVisible = icons != IntPtr.Zero && IsWindowVisible(icons),
        minimized = new List<SavedWindow>(),
        windows = new List<SavedWindow>(),
      };
    }

    // Record every window before changing any. They're saved front to back, so Curtain Call can restack them in order
    var others = windows.Where(h => h != target && !IsRaycast(h)).ToList();
    state.minimized.AddRange(others.Select(Describe));
    if (!state.windows.Any(w => w.hwnd == (long)target)) {
      var placement = GetPlacement(target);
      var entry = Describe(target);
      entry.showCmd = placement.showCmd;
      entry.normal = new[] { placement.normalPos.Left, placement.normalPos.Top, placement.normalPos.Right, placement.normalPos.Bottom };
      state.windows.Add(entry);
    }
    // Save before changing anything, so Curtain Call can recover from a failure partway through
    WriteState(state);

    // A maximized window ignores size changes until it's restored
    if (GetPlacement(target).showCmd == 3) ShowWindow(target, 9); // SW_RESTORE
    Center(target);
    Focus(target);
    foreach (var h in others) ShowWindow(h, 7); // SW_SHOWMINNOACTIVE skips the focus hand-off between windows

    // Windows takes about half a second to switch the taskbar, so do it once the show window is in place
    if (starting) {
      if (state.iconsVisible) ShowWindow(icons, 0);
      SetTaskbarAutoHide(true);
    }

    return "It's showtime!";
  }

  static string ExitDemo() {
    var state = ReadState();
    if (state == null) return "No show running";

    int missed = 0;

    // They were saved front to back, so restore back to front to keep their stacking order
    for (int i = state.minimized.Count - 1; i >= 0; i--) {
      var hWnd = Resolve(state.minimized[i]);
      if (hWnd == IntPtr.Zero) { missed++; continue; }
      if (IsIconic(hWnd)) ShowWindow(hWnd, 4); // SW_SHOWNOACTIVATE
      BringWindowToTop(hWnd);
    }

    // Restore the show windows last so they end up in front, as they were when the show started
    foreach (var saved in state.windows) {
      var hWnd = Resolve(saved);
      if (hWnd == IntPtr.Zero) { missed++; continue; }
      var p = GetPlacement(hWnd);
      p.flags = 0;
      p.showCmd = saved.showCmd;
      p.normalPos = new RECT { Left = saved.normal[0], Top = saved.normal[1], Right = saved.normal[2], Bottom = saved.normal[3] };
      SetWindowPlacement(hWnd, ref p);
      Focus(hWnd);
    }

    // The taskbar is the slow part, so it comes back after the windows
    if (state.iconsVisible) {
      var icons = DesktopIcons();
      if (icons != IntPtr.Zero) ShowWindow(icons, 5); else missed++;
    }
    SetTaskbarAutoHide(state.taskbarAutoHide);

    File.Delete(StateFile);
    if (missed == 0) return "Curtains closed";
    return "Curtains closed, but " + missed + (missed == 1 ? " item" : " items") + " couldn't be restored";
  }

  static State ReadState() {
    if (!File.Exists(StateFile)) return null;
    return new JavaScriptSerializer().Deserialize<State>(File.ReadAllText(StateFile, Encoding.UTF8));
  }

  static void WriteState(State state) {
    Directory.CreateDirectory(StateDir);
    // Write to a temp file and swap it in, so a crash never leaves half a file
    var temp = StateFile + ".tmp";
    File.WriteAllText(temp, ToJson(state), Encoding.UTF8);
    if (File.Exists(StateFile)) File.Replace(temp, StateFile, null); else File.Move(temp, StateFile);
  }

  // Written by hand because loading the JSON serializer costs a noticeable pause before the show starts
  static string ToJson(State state) {
    var json = new StringBuilder();
    json.Append("{\"taskbarAutoHide\":").Append(state.taskbarAutoHide ? "true" : "false");
    json.Append(",\"iconsVisible\":").Append(state.iconsVisible ? "true" : "false");
    json.Append(",\"minimized\":").Append(ToJson(state.minimized));
    json.Append(",\"windows\":").Append(ToJson(state.windows)).Append("}");
    return json.ToString();
  }

  static string ToJson(List<SavedWindow> windows) {
    return "[" + string.Join(",", windows.Select(w =>
      "{\"hwnd\":" + w.hwnd + ",\"pid\":" + w.pid + ",\"app\":" + Quote(w.app) + ",\"title\":" + Quote(w.title) +
      ",\"showCmd\":" + w.showCmd + ",\"normal\":" + (w.normal == null ? "null" : "[" + string.Join(",", w.normal) + "]") + "}")) + "]";
  }

  static string Quote(string s) {
    var quoted = new StringBuilder("\"");
    foreach (char c in s ?? "") {
      if (c == '"' || c == '\\') quoted.Append('\\').Append(c);
      else if (c < 0x20) quoted.Append("\\u").Append(((int)c).ToString("x4"));
      else quoted.Append(c);
    }
    return quoted.Append('"').ToString();
  }

  static string Title(IntPtr hWnd) { var s = new StringBuilder(512); GetWindowText(hWnd, s, 512); return s.ToString(); }
  static string ClassOf(IntPtr hWnd) { var s = new StringBuilder(256); GetClassName(hWnd, s, 256); return s.ToString(); }
  static uint ProcessId(IntPtr hWnd) { uint pid; GetWindowThreadProcessId(hWnd, out pid); return pid; }

  static string ProcessName(IntPtr hWnd) {
    try { return Process.GetProcessById((int)ProcessId(hWnd)).ProcessName; } catch (Exception) { return ""; }
  }

  static bool IsRaycast(IntPtr hWnd) { return NeverMinimize.Contains(ProcessName(hWnd)); }

  static SavedWindow Describe(IntPtr hWnd) {
    return new SavedWindow { hwnd = (long)hWnd, pid = ProcessId(hWnd), app = ProcessName(hWnd), title = Title(hWnd) };
  }

  // Window handles get reused once a window closes, so also check the same process still owns it
  static IntPtr Resolve(SavedWindow saved) {
    var hWnd = new IntPtr(saved.hwnd);
    return IsWindow(hWnd) && ProcessId(hWnd) == saved.pid ? hWnd : IntPtr.Zero;
  }

  static bool IsCloaked(IntPtr hWnd) {
    int cloaked; return DwmGetWindowAttribute(hWnd, 14, out cloaked, 4) == 0 && cloaked != 0;
  }

  // The windows that show in Alt+Tab, front to back
  static List<IntPtr> AppWindows() {
    var list = new List<IntPtr>();
    EnumWindows((h, _) => {
      if (!IsWindowVisible(h) || IsCloaked(h)) return true;
      if (GetWindow(h, 4) != IntPtr.Zero) return true; // owned windows like dialogs move with their owner
      if ((GetWindowLong(h, -20) & 0x80) != 0) return true; // tool windows
      var cls = ClassOf(h);
      if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd") return true;
      if (Title(h).Length == 0) return true;
      list.Add(h);
      return true;
    }, IntPtr.Zero);
    return list;
  }

  static WINDOWPLACEMENT GetPlacement(IntPtr hWnd) {
    var p = new WINDOWPLACEMENT(); p.length = Marshal.SizeOf(p); GetWindowPlacement(hWnd, ref p); return p;
  }

  // Windows 10 and 11 draw an invisible resize border around most windows, so measure the visible frame
  static RECT VisibleFrame(IntPtr hWnd) {
    RECT r;
    if (DwmGetWindowAttribute(hWnd, 9, out r, Marshal.SizeOf(typeof(RECT))) != 0) GetWindowRect(hWnd, out r);
    return r;
  }

  static void Center(IntPtr hWnd) {
    var info = new MONITORINFO(); info.cbSize = Marshal.SizeOf(info);
    GetMonitorInfo(MonitorFromWindow(hWnd, 2), ref info);
    var screen = info.rcMonitor;
    int sw = screen.Right - screen.Left, sh = screen.Bottom - screen.Top;
    int w = (int)Math.Round(sw * Scale), h = (int)Math.Round(sh * Scale);

    for (int pass = 0; pass < 2; pass++) {
      RECT outer, visible = VisibleFrame(hWnd);
      GetWindowRect(hWnd, out outer);
      int padL = visible.Left - outer.Left, padT = visible.Top - outer.Top;
      int padR = outer.Right - visible.Right, padB = outer.Bottom - visible.Bottom;
      // Center again using the size the app actually accepted, since some windows have size limits
      if (pass == 1) { w = visible.Right - visible.Left; h = visible.Bottom - visible.Top; }
      int x = screen.Left + (sw - w) / 2, y = screen.Top + (sh - h) / 2;
      SetWindowPos(hWnd, IntPtr.Zero, x - padL, y - padT, w + padL + padR, h + padT + padB, 0x0004 | 0x0010);
    }
  }

  static IntPtr DesktopIcons() {
    // Icons live in a list view under Progman, or under a WorkerW once wallpaper slideshows have run
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, _) => {
      var cls = ClassOf(h);
      if (cls != "Progman" && cls != "WorkerW") return true;
      EnumChildWindows(h, (c, __) => {
        if (ClassOf(c) == "SysListView32" && ClassOf(GetAncestor(c, 1)) == "SHELLDLL_DefView") { found = c; return false; }
        return true;
      }, IntPtr.Zero);
      return found == IntPtr.Zero;
    }, IntPtr.Zero);
    return found;
  }

  static bool TaskbarAutoHide() {
    var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(d);
    return ((long)SHAppBarMessage(4, ref d) & 1) != 0;
  }

  static void SetTaskbarAutoHide(bool on) {
    var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(d);
    long state = (long)SHAppBarMessage(4, ref d);
    d.lParam = new IntPtr(on ? (state | 1) : (state & ~1L));
    SHAppBarMessage(10, ref d);
  }

  static void Focus(IntPtr hWnd) {
    // Windows only lets the app that has focus hand it on, so tap Alt to be allowed
    keybd_event(0x12, 0, 0, UIntPtr.Zero);
    keybd_event(0x12, 0, 2, UIntPtr.Zero);
    BringWindowToTop(hWnd);
    SetForegroundWindow(hWnd);
  }
}
