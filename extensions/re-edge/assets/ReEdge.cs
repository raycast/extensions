// Re-Edge helper. Raycast compiles this once with the .NET Framework 4 compiler built into Windows,
// using Windows UI Automation and Win32 APIs to list Edge windows/tabs, detect audio state,
// read the active tab title/URL, restore minimized windows, switch tabs, mute audio, and close tabs.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Automation;

public static class Program {
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
  delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hWnd, int cmd);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hWnd, uint cmd);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hWnd, int index);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder s, int max);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hWnd, StringBuilder s, int max);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hWnd, int attr, out int v, int size);

  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool QueryFullProcessImageName(IntPtr hProcess, int flags, StringBuilder exeName, ref int size);

  const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
  const int SW_RESTORE = 9;

  class TabInfo {
    public int Index;
    public string Title;
    public bool Selected;
    public string Audio; // "playing", "muted", or "none"
    public bool Pinned;
  }

  class WindowInfo {
    public long Hwnd;
    public uint Pid;
    public string Title;
    public bool Minimized;
    public string ActiveUrl;
    public string ActiveTabTitle;
    public List<TabInfo> Tabs = new List<TabInfo>();
  }

  public static int Main(string[] args) {
    Console.OutputEncoding = Encoding.UTF8;
    try {
      if (args.Length == 0) {
        Console.Error.WriteLine("Usage: ReEdge.exe <list-tabs|active-url|active-tab|activate|close-tab|toggle-mute|mute-all|focus-window> ...");
        return 1;
      }

      string cmd = args[0];
      if (cmd == "list-tabs") {
        string exeFilter = args.Length > 1 ? args[1] : "";
        Console.WriteLine(ListTabs(exeFilter));
        return 0;
      }
      if (cmd == "active-url" || cmd == "active-tab") {
        string exeFilter = args.Length > 1 ? args[1] : "";
        Console.WriteLine(ActiveTab(exeFilter));
        return 0;
      }
      if (cmd == "activate") {
        if (args.Length < 3) {
          Console.Error.WriteLine("Usage: ReEdge.exe activate <hwnd> <tabIndex> [tabTitle]");
          return 1;
        }
        long hwndVal = long.Parse(args[1]);
        int tabIndex = int.Parse(args[2]);
        string tabTitle = args.Length > 3 ? args[3] : "";
        Console.WriteLine(ActivateTab(new IntPtr(hwndVal), tabIndex, tabTitle));
        return 0;
      }
      if (cmd == "close-tab") {
        if (args.Length < 3) {
          Console.Error.WriteLine("Usage: ReEdge.exe close-tab <hwnd> <tabIndex> [tabTitle]");
          return 1;
        }
        long hwndVal = long.Parse(args[1]);
        int tabIndex = int.Parse(args[2]);
        string tabTitle = args.Length > 3 ? args[3] : "";
        Console.WriteLine(CloseTab(new IntPtr(hwndVal), tabIndex, tabTitle));
        return 0;
      }
      if (cmd == "toggle-mute") {
        if (args.Length < 3) {
          Console.Error.WriteLine("Usage: ReEdge.exe toggle-mute <hwnd> <tabIndex> [tabTitle]");
          return 1;
        }
        long hwndVal = long.Parse(args[1]);
        int tabIndex = int.Parse(args[2]);
        string tabTitle = args.Length > 3 ? args[3] : "";
        Console.WriteLine(ToggleMuteTab(new IntPtr(hwndVal), tabIndex, tabTitle));
        return 0;
      }
      if (cmd == "mute-all") {
        string exeFilter = args.Length > 1 ? args[1] : "";
        Console.WriteLine(MuteAllPlaying(exeFilter));
        return 0;
      }
      if (cmd == "focus-window") {
        if (args.Length < 2) {
          Console.Error.WriteLine("Usage: ReEdge.exe focus-window <hwnd>");
          return 1;
        }
        long hwndVal = long.Parse(args[1]);
        Console.WriteLine(FocusWindow(new IntPtr(hwndVal)));
        return 0;
      }

      Console.Error.WriteLine("Unknown command: " + cmd);
      return 1;
    } catch (Exception e) {
      Console.Error.WriteLine(e.Message);
      return 1;
    }
  }

  static List<IntPtr> FindEdgeWindows(string exeFilter) {
    var result = new List<IntPtr>();
    var pidPathCache = new Dictionary<uint, string>();
    string normFilter = NormalizePath(exeFilter);

    EnumWindows((h, _) => {
      if (!IsWindowVisible(h)) return true;
      if (GetWindow(h, 4) != IntPtr.Zero) return true; // owned windows
      if ((GetWindowLong(h, -20) & 0x80) != 0) return true; // tool windows
      if (IsCloaked(h)) return true;

      string cls = ClassOf(h);
      if (cls != "Chrome_WidgetWin_1") return true;

      string title = Title(h);
      if (title.Length == 0) return true;

      uint pid = ProcessId(h);
      string exePath;
      if (!pidPathCache.TryGetValue(pid, out exePath)) {
        exePath = GetProcessImagePath(pid);
        pidPathCache[pid] = exePath;
      }
      if (string.IsNullOrEmpty(exePath)) return true;

      string fileName = Path.GetFileName(exePath);
      if (!fileName.Equals("msedge.exe", StringComparison.OrdinalIgnoreCase)) return true;

      if (!string.IsNullOrEmpty(normFilter)) {
        if (!NormalizePath(exePath).Equals(normFilter, StringComparison.OrdinalIgnoreCase)) return true;
      }

      result.Add(h);
      return true;
    }, IntPtr.Zero);

    return result;
  }

  static string ListTabs(string exeFilter) {
    var windows = new List<WindowInfo>();
    foreach (var h in FindEdgeWindows(exeFilter)) {
      var info = new WindowInfo {
        Hwnd = (long)h,
        Pid = ProcessId(h),
        Title = Title(h),
        Minimized = IsIconic(h),
        ActiveUrl = "",
        ActiveTabTitle = ""
      };

      try {
        InspectWindowChrome(h, info);
      } catch (Exception) {
        // Window may have closed or UIA tree may be suspended while minimized
      }

      windows.Add(info);
    }

    var sb = new StringBuilder();
    sb.Append('[');
    for (int i = 0; i < windows.Count; i++) {
      if (i > 0) sb.Append(',');
      var w = windows[i];
      sb.Append("{\"hwnd\":").Append(w.Hwnd);
      sb.Append(",\"pid\":").Append(w.Pid);
      sb.Append(",\"title\":").Append(Quote(w.Title));
      sb.Append(",\"minimized\":").Append(w.Minimized ? "true" : "false");
      sb.Append(",\"activeUrl\":").Append(Quote(w.ActiveUrl));
      sb.Append(",\"activeTabTitle\":").Append(Quote(w.ActiveTabTitle));
      sb.Append(",\"tabs\":[");
      for (int j = 0; j < w.Tabs.Count; j++) {
        if (j > 0) sb.Append(',');
        var t = w.Tabs[j];
        sb.Append("{\"index\":").Append(t.Index);
        sb.Append(",\"title\":").Append(Quote(t.Title));
        sb.Append(",\"selected\":").Append(t.Selected ? "true" : "false");
        sb.Append(",\"audio\":").Append(Quote(t.Audio ?? "none"));
        sb.Append(",\"pinned\":").Append(t.Pinned ? "true" : "false");
        sb.Append('}');
      }
      sb.Append("]}");
    }
    sb.Append(']');
    return sb.ToString();
  }

  static string ActiveTab(string exeFilter) {
    var hwnds = FindEdgeWindows(exeFilter);
    if (hwnds.Count == 0) {
      return "{\"found\":false}";
    }

    // Prefer the frontmost non-minimized window; if all are minimized, take the frontmost window
    IntPtr target = hwnds.FirstOrDefault(h => !IsIconic(h));
    if (target == IntPtr.Zero) target = hwnds[0];

    var info = new WindowInfo {
      Hwnd = (long)target,
      Pid = ProcessId(target),
      Title = Title(target),
      Minimized = IsIconic(target),
      ActiveUrl = "",
      ActiveTabTitle = ""
    };

    try {
      InspectWindowChrome(target, info, tabsNeeded: true);
    } catch (Exception) {}

    return "{\"found\":true,\"hwnd\":" + info.Hwnd +
      ",\"title\":" + Quote(info.Title) +
      ",\"activeTabTitle\":" + Quote(info.ActiveTabTitle) +
      ",\"minimized\":" + (info.Minimized ? "true" : "false") +
      ",\"url\":" + Quote(info.ActiveUrl) + "}";
  }

  static string FocusWindow(IntPtr hWnd) {
    if (!IsWindow(hWnd)) {
      throw new Exception("Edge window is no longer open");
    }
    bool wasMinimized = IsIconic(hWnd);
    if (wasMinimized) {
      ShowWindow(hWnd, SW_RESTORE);
    }
    Focus(hWnd);
    return "{\"ok\":true,\"restored\":" + (wasMinimized ? "true" : "false") + "}";
  }

  static string ActivateTab(IntPtr hWnd, int tabIndex, string tabTitle) {
    if (!IsWindow(hWnd)) {
      throw new Exception("Edge window is no longer open");
    }

    bool wasMinimized = IsIconic(hWnd);
    if (wasMinimized) {
      ShowWindow(hWnd, SW_RESTORE);
    }
    Focus(hWnd);

    List<AutomationElement> tabElements = WaitForTabElements(hWnd, wasMinimized ? 15 : 3);
    if (tabElements.Count > 0) {
      AutomationElement chosen = MatchTabElement(tabElements, tabIndex, tabTitle);
      if (chosen != null) {
        SelectTabElement(chosen);
      }
    }

    Focus(hWnd);
    return "{\"ok\":true,\"restored\":" + (wasMinimized ? "true" : "false") + ",\"tabCount\":" + tabElements.Count + "}";
  }

  static string CloseTab(IntPtr hWnd, int tabIndex, string tabTitle) {
    if (!IsWindow(hWnd)) {
      throw new Exception("Edge window is no longer open");
    }

    var tabElements = FindTabElements(hWnd);
    if (tabElements.Count == 0 && IsIconic(hWnd)) {
      ShowWindow(hWnd, SW_RESTORE);
      tabElements = WaitForTabElements(hWnd, 15);
    }

    int beforeCount = tabElements.Count;
    AutomationElement chosen = MatchTabElement(tabElements, tabIndex, tabTitle);
    if (chosen == null) {
      throw new Exception("Could not find that tab in Edge");
    }

    // Remember the currently selected tab so we can restore it if we have to select a background tab to close it
    AutomationElement previousSelected = null;
    foreach (var el in tabElements) {
      try {
        object pat;
        if (el.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pat) &&
            ((SelectionItemPattern)pat).Current.IsSelected) {
          previousSelected = el;
          break;
        }
      } catch (Exception) {}
    }

    AutomationElement closeBtn = FindCloseButton(chosen);
    bool btnVisible = false;
    if (closeBtn != null) {
      try {
        btnVisible = !closeBtn.Current.IsOffscreen && closeBtn.Current.BoundingRectangle.Width > 0;
      } catch (Exception) {}
    }

    // Background tabs in Edge hide their close button until selected; invoke directly if visible,
    // otherwise select the tab briefly so Edge reveals its close button, invoke it, then restore selection.
    bool switchedToClose = false;
    if (closeBtn != null && btnVisible) {
      InvokeButton(closeBtn);
    } else {
      SelectTabElement(chosen);
      switchedToClose = true;
      Thread.Sleep(60);
      closeBtn = FindCloseButton(chosen);
      if (closeBtn == null) {
        throw new Exception("This tab has no close button (it may be pinned)");
      }
      if (!InvokeButton(closeBtn)) {
        throw new Exception("Could not invoke close button on tab");
      }
    }

    // Verify the tab actually closed; if Edge ignored an offscreen invoke, select + invoke as fallback
    Thread.Sleep(80);
    if (!switchedToClose && FindTabElements(hWnd).Count >= beforeCount) {
      SelectTabElement(chosen);
      switchedToClose = true;
      Thread.Sleep(60);
      closeBtn = FindCloseButton(chosen);
      if (closeBtn != null) InvokeButton(closeBtn);
      Thread.Sleep(80);
    }

    if (switchedToClose && previousSelected != null && previousSelected != chosen) {
      try { SelectTabElement(previousSelected); } catch (Exception) {}
    }

    return "{\"ok\":true}";
  }

  static string ToggleMuteTab(IntPtr hWnd, int tabIndex, string tabTitle) {
    if (!IsWindow(hWnd)) {
      throw new Exception("Edge window is no longer open");
    }

    var tabElements = FindTabElements(hWnd);
    if (tabElements.Count == 0 && IsIconic(hWnd)) {
      ShowWindow(hWnd, SW_RESTORE);
      tabElements = WaitForTabElements(hWnd, 15);
    }

    AutomationElement chosen = MatchTabElement(tabElements, tabIndex, tabTitle);
    if (chosen == null) {
      throw new Exception("Could not find that tab in Edge");
    }

    AutomationElement muteBtn = FindMuteButton(chosen);
    if (muteBtn == null) {
      throw new Exception("This tab isn't playing or muting audio");
    }

    string btnName = SafeName(muteBtn);
    bool wasMuted = btnName.IndexOf("unmute", StringComparison.OrdinalIgnoreCase) >= 0;

    if (!InvokeButton(muteBtn)) {
      throw new Exception("Could not toggle audio on tab");
    }

    return "{\"ok\":true,\"muted\":" + (wasMuted ? "false" : "true") + "}";
  }

  static string MuteAllPlaying(string exeFilter) {
    var mutedTitles = new List<string>();
    foreach (var h in FindEdgeWindows(exeFilter)) {
      try {
        var tabElements = FindTabElements(h);
        foreach (var tab in tabElements) {
          AutomationElement muteBtn = FindMuteButton(tab);
          if (muteBtn == null) continue;
          string btnName = SafeName(muteBtn);
          // Only click buttons that will mute (skip tabs already muted whose button says "Unmute")
          bool isUnmute = btnName.IndexOf("unmute", StringComparison.OrdinalIgnoreCase) >= 0;
          if (!isUnmute && InvokeButton(muteBtn)) {
            mutedTitles.Add(CleanTabTitle(SafeName(tab)));
          }
        }
      } catch (Exception) {}
    }

    var sb = new StringBuilder();
    sb.Append("{\"ok\":true,\"mutedCount\":").Append(mutedTitles.Count).Append(",\"titles\":[");
    for (int i = 0; i < mutedTitles.Count; i++) {
      if (i > 0) sb.Append(',');
      sb.Append(Quote(mutedTitles[i]));
    }
    sb.Append("]}");
    return sb.ToString();
  }

  static List<AutomationElement> WaitForTabElements(IntPtr hWnd, int maxAttempts) {
    var tabElements = new List<AutomationElement>();
    for (int attempt = 0; attempt < maxAttempts; attempt++) {
      tabElements = FindTabElements(hWnd);
      if (tabElements.Count > 0) break;
      Thread.Sleep(40);
    }
    return tabElements;
  }

  // Edge exposes EdgeTabCloseButton in RawView (not ControlView), so walk RawViewWalker.
  static AutomationElement FindCloseButton(AutomationElement tabEl) {
    var walker = TreeWalker.RawViewWalker;
    try {
      var child = walker.GetFirstChild(tabEl);
      AutomationElement nameFallback = null;
      while (child != null) {
        try {
          if (child.Current.ControlType == ControlType.Button) {
            string cls = child.Current.ClassName ?? "";
            if (cls.Equals("EdgeTabCloseButton", StringComparison.OrdinalIgnoreCase) ||
                cls.Equals("TabCloseButton", StringComparison.OrdinalIgnoreCase)) {
              return child;
            }
            string name = SafeName(child);
            if (nameFallback == null && name.IndexOf("close", StringComparison.OrdinalIgnoreCase) >= 0) {
              nameFallback = child;
            }
          }
        } catch (Exception) {}
        child = walker.GetNextSibling(child);
      }
      return nameFallback;
    } catch (Exception) {
      return null;
    }
  }

  // Silent Edge tabs still keep a hidden AlertIndicatorButton in RawView, so check ControlView first
  // (where Edge only exposes active audio indicators) and verify visibility in RawView fallback.
  static AutomationElement FindMuteButton(AutomationElement tabEl) {
    var ctrlWalker = TreeWalker.ControlViewWalker;
    try {
      var child = ctrlWalker.GetFirstChild(tabEl);
      while (child != null) {
        try {
          if (child.Current.ControlType == ControlType.Button) {
            string cls = child.Current.ClassName ?? "";
            string name = SafeName(child);
            if (cls.Equals("AlertIndicatorButton", StringComparison.OrdinalIgnoreCase) ||
                name.IndexOf("mute", StringComparison.OrdinalIgnoreCase) >= 0 ||
                name.IndexOf("audio", StringComparison.OrdinalIgnoreCase) >= 0) {
              return child;
            }
          }
        } catch (Exception) {}
        child = ctrlWalker.GetNextSibling(child);
      }
    } catch (Exception) {}

    var rawWalker = TreeWalker.RawViewWalker;
    try {
      var child = rawWalker.GetFirstChild(tabEl);
      while (child != null) {
        try {
          if (child.Current.ControlType == ControlType.Button) {
            string cls = child.Current.ClassName ?? "";
            if (cls.Equals("AlertIndicatorButton", StringComparison.OrdinalIgnoreCase)) {
              if (!child.Current.IsOffscreen && child.Current.BoundingRectangle.Width > 0) {
                return child;
              }
            }
          }
        } catch (Exception) {}
        child = rawWalker.GetNextSibling(child);
      }
    } catch (Exception) {}

    return null;
  }

  static string DetectTabAudioState(AutomationElement tabEl, string rawName) {
    if (rawName.IndexOf("Audio muted", StringComparison.OrdinalIgnoreCase) >= 0 ||
        rawName.IndexOf(" - Muted", StringComparison.OrdinalIgnoreCase) >= 0) {
      return "muted";
    }
    if (rawName.IndexOf("Audio playing", StringComparison.OrdinalIgnoreCase) >= 0 ||
        rawName.IndexOf("Playing audio", StringComparison.OrdinalIgnoreCase) >= 0) {
      return "playing";
    }

    // Fast check: in ControlView, Edge only adds an AlertIndicatorButton child when audio is active
    var ctrlWalker = TreeWalker.ControlViewWalker;
    try {
      var child = ctrlWalker.GetFirstChild(tabEl);
      while (child != null) {
        try {
          if (child.Current.ControlType == ControlType.Button) {
            string cls = child.Current.ClassName ?? "";
            string btnName = SafeName(child);
            if (cls.Equals("AlertIndicatorButton", StringComparison.OrdinalIgnoreCase) ||
                btnName.IndexOf("mute", StringComparison.OrdinalIgnoreCase) >= 0) {
              if (btnName.IndexOf("unmute", StringComparison.OrdinalIgnoreCase) >= 0) return "muted";
              if (btnName.IndexOf("mute", StringComparison.OrdinalIgnoreCase) >= 0) return "playing";
            }
          }
        } catch (Exception) {}
        child = ctrlWalker.GetNextSibling(child);
      }
    } catch (Exception) {}

    return "none";
  }

  static bool InvokeButton(AutomationElement btn) {
    try {
      object pattern;
      if (btn.TryGetCurrentPattern(InvokePattern.Pattern, out pattern)) {
        ((InvokePattern)pattern).Invoke();
        return true;
      }
    } catch (Exception) {}
    return false;
  }

  static AutomationElement MatchTabElement(List<AutomationElement> elements, int tabIndex, string tabTitle) {
    string cleanTarget = CleanTabTitle(tabTitle);

    if (!string.IsNullOrEmpty(tabTitle)) {
      // 1. Exact raw match (prefer closest index if duplicates exist)
      var exact = elements
        .Select((el, idx) => new { el, idx, name = SafeName(el) })
        .Where(x => x.name == tabTitle)
        .OrderBy(x => Math.Abs(x.idx - tabIndex))
        .FirstOrDefault();
      if (exact != null) return exact.el;

      // 2. Cleaned title exact match (case-insensitive)
      if (!string.IsNullOrEmpty(cleanTarget)) {
        var cleanExact = elements
          .Select((el, idx) => new { el, idx, clean = CleanTabTitle(SafeName(el)) })
          .Where(x => x.clean.Equals(cleanTarget, StringComparison.OrdinalIgnoreCase))
          .OrderBy(x => Math.Abs(x.idx - tabIndex))
          .FirstOrDefault();
        if (cleanExact != null) return cleanExact.el;

        // 3. Prefix or substring match
        var partial = elements
          .Select((el, idx) => new { el, idx, clean = CleanTabTitle(SafeName(el)) })
          .Where(x => !string.IsNullOrEmpty(x.clean) && (
            x.clean.StartsWith(cleanTarget, StringComparison.OrdinalIgnoreCase) ||
            cleanTarget.StartsWith(x.clean, StringComparison.OrdinalIgnoreCase) ||
            x.clean.IndexOf(cleanTarget, StringComparison.OrdinalIgnoreCase) >= 0))
          .OrderBy(x => Math.Abs(x.idx - tabIndex))
          .FirstOrDefault();
        if (partial != null) return partial.el;
      }
    }

    // 4. Fallback to tab index
    if (tabIndex >= 0 && tabIndex < elements.Count) {
      return elements[tabIndex];
    }

    return null;
  }

  static void SelectTabElement(AutomationElement el) {
    object pattern;
    if (el.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pattern)) {
      ((SelectionItemPattern)pattern).Select();
      return;
    }
    if (el.TryGetCurrentPattern(InvokePattern.Pattern, out pattern)) {
      ((InvokePattern)pattern).Invoke();
      return;
    }
    try { el.SetFocus(); } catch (Exception) {}
  }

  // Pruned UIA walk over browser chrome only: skips ControlType.Document (web page DOM)
  // so tab discovery stays fast even with large web apps open.
  static void InspectWindowChrome(IntPtr hWnd, WindowInfo info, bool tabsNeeded = true) {
    var root = AutomationElement.FromHandle(hWnd);
    if (root == null) return;

    var walker = TreeWalker.ControlViewWalker;
    var stack = new Stack<AutomationElement>();
    stack.Push(root);

    int visited = 0;
    const int MaxNodes = 2500;
    string fallbackEditUrl = "";

    while (stack.Count > 0 && visited < MaxNodes) {
      var el = stack.Pop();
      visited++;

      ControlType ct;
      try {
        ct = el.Current.ControlType;
      } catch (Exception) {
        continue;
      }

      if (ct == ControlType.Document) continue;

      if (tabsNeeded && ct == ControlType.TabItem) {
        string name = SafeName(el);
        if (!string.IsNullOrEmpty(name)) {
          bool selected = false;
          try {
            object pat;
            if (el.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pat)) {
              selected = ((SelectionItemPattern)pat).Current.IsSelected;
            }
          } catch (Exception) {}

          string audio = DetectTabAudioState(el, name);
          bool pinned = name.IndexOf(" - Pinned", StringComparison.OrdinalIgnoreCase) >= 0;

          if (selected && string.IsNullOrEmpty(info.ActiveTabTitle)) {
            info.ActiveTabTitle = CleanTabTitle(name);
          }

          info.Tabs.Add(new TabInfo {
            Index = info.Tabs.Count,
            Title = name,
            Selected = selected,
            Audio = audio,
            Pinned = pinned
          });
        }
        continue;
      }

      if (ct == ControlType.Edit && string.IsNullOrEmpty(info.ActiveUrl)) {
        try {
          string autoId = el.Current.AutomationId ?? "";
          string name = el.Current.Name ?? "";
          object valPat;
          if (el.TryGetCurrentPattern(ValuePattern.Pattern, out valPat)) {
            string val = (((ValuePattern)valPat).Current.Value ?? "").Trim();
            if (!string.IsNullOrEmpty(val)) {
              bool isAddressBar =
                autoId == "view_1017" ||
                autoId == "view_1022" ||
                autoId.IndexOf("address", StringComparison.OrdinalIgnoreCase) >= 0 ||
                name.IndexOf("address", StringComparison.OrdinalIgnoreCase) >= 0 ||
                name.IndexOf("url", StringComparison.OrdinalIgnoreCase) >= 0;

              if (isAddressBar) {
                info.ActiveUrl = NormalizeUrl(val);
              } else if (string.IsNullOrEmpty(fallbackEditUrl) && LooksLikeUrl(val)) {
                fallbackEditUrl = NormalizeUrl(val);
              }
            }
          }
        } catch (Exception) {}
        continue;
      }

      try {
        var children = new List<AutomationElement>();
        var child = walker.GetFirstChild(el);
        while (child != null) {
          children.Add(child);
          child = walker.GetNextSibling(child);
        }
        for (int i = children.Count - 1; i >= 0; i--) {
          stack.Push(children[i]);
        }
      } catch (Exception) {}
    }

    if (string.IsNullOrEmpty(info.ActiveUrl) && !string.IsNullOrEmpty(fallbackEditUrl)) {
      info.ActiveUrl = fallbackEditUrl;
    }
  }

  static List<AutomationElement> FindTabElements(IntPtr hWnd) {
    var result = new List<AutomationElement>();
    var root = AutomationElement.FromHandle(hWnd);
    if (root == null) return result;

    var walker = TreeWalker.ControlViewWalker;
    var stack = new Stack<AutomationElement>();
    stack.Push(root);

    int visited = 0;
    const int MaxNodes = 2500;

    while (stack.Count > 0 && visited < MaxNodes) {
      var el = stack.Pop();
      visited++;

      ControlType ct;
      try { ct = el.Current.ControlType; } catch (Exception) { continue; }
      if (ct == ControlType.Document) continue;

      if (ct == ControlType.TabItem) {
        if (!string.IsNullOrEmpty(SafeName(el))) {
          result.Add(el);
        }
        continue;
      }

      try {
        var children = new List<AutomationElement>();
        var child = walker.GetFirstChild(el);
        while (child != null) {
          children.Add(child);
          child = walker.GetNextSibling(child);
        }
        for (int i = children.Count - 1; i >= 0; i--) {
          stack.Push(children[i]);
        }
      } catch (Exception) {}
    }

    return result;
  }

  static string SafeName(AutomationElement el) {
    try { return (el.Current.Name ?? "").Trim(); } catch (Exception) { return ""; }
  }

  static readonly Regex MemoryUsageSuffix = new Regex(
    @"\s+-\s+(?:High\s+)?Memory\s+usage\s+-\s+[\d.,]+\s*(?:B|KB|MB|GB|TB)$",
    RegexOptions.IgnoreCase | RegexOptions.Compiled);

  static string CleanTabTitle(string title) {
    if (string.IsNullOrEmpty(title)) return "";
    string t = title.Replace("\u200B", "").Trim();
    string[] suffixes = {
      " - Audio playing",
      " - Audio muted",
      " - Playing audio",
      " - Muted",
      " - Sleeping tab",
      " - Sleeping",
      " - Pinned",
      " - Memory Saver"
    };
    bool changed = true;
    while (changed) {
      changed = false;
      string stripped = MemoryUsageSuffix.Replace(t, "").Trim();
      if (stripped.Length != t.Length) {
        t = stripped;
        changed = true;
      }
      foreach (var s in suffixes) {
        if (t.EndsWith(s, StringComparison.OrdinalIgnoreCase)) {
          t = t.Substring(0, t.Length - s.Length).Trim();
          changed = true;
        }
      }
    }
    return t;
  }

  static bool LooksLikeUrl(string s) {
    if (string.IsNullOrWhiteSpace(s) || s.Contains(" ")) return false;
    if (s.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
        s.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ||
        s.StartsWith("edge://", StringComparison.OrdinalIgnoreCase) ||
        s.StartsWith("chrome://", StringComparison.OrdinalIgnoreCase) ||
        s.StartsWith("file://", StringComparison.OrdinalIgnoreCase) ||
        s.StartsWith("about:", StringComparison.OrdinalIgnoreCase)) return true;
    return s.Contains(".") || s.StartsWith("localhost", StringComparison.OrdinalIgnoreCase);
  }

  static string NormalizeUrl(string val) {
    if (string.IsNullOrWhiteSpace(val)) return "";
    if (val.Contains("://") || val.StartsWith("about:", StringComparison.OrdinalIgnoreCase)) return val;
    if (LooksLikeUrl(val)) return "https://" + val;
    return val;
  }

  static string Title(IntPtr hWnd) { var s = new StringBuilder(512); GetWindowText(hWnd, s, 512); return s.ToString(); }
  static string ClassOf(IntPtr hWnd) { var s = new StringBuilder(256); GetClassName(hWnd, s, 256); return s.ToString(); }
  static uint ProcessId(IntPtr hWnd) { uint pid; GetWindowThreadProcessId(hWnd, out pid); return pid; }

  static string GetProcessImagePath(uint pid) {
    IntPtr h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
    if (h == IntPtr.Zero) return "";
    try {
      var sb = new StringBuilder(1024);
      int size = sb.Capacity;
      return QueryFullProcessImageName(h, 0, sb, ref size) ? sb.ToString() : "";
    } finally {
      CloseHandle(h);
    }
  }

  static string NormalizePath(string p) {
    if (string.IsNullOrEmpty(p)) return "";
    try { return Path.GetFullPath(p).TrimEnd('\\'); } catch (Exception) { return p.TrimEnd('\\'); }
  }

  static bool IsCloaked(IntPtr hWnd) {
    int cloaked;
    return DwmGetWindowAttribute(hWnd, 14, out cloaked, 4) == 0 && cloaked != 0;
  }

  static void Focus(IntPtr hWnd) {
    // Windows only lets the foreground process hand off focus, so tap Alt to allow it
    keybd_event(0x12, 0, 0, UIntPtr.Zero);
    keybd_event(0x12, 0, 2, UIntPtr.Zero);
    BringWindowToTop(hWnd);
    SetForegroundWindow(hWnd);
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
}
