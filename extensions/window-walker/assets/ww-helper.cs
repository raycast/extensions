// Native helper for Window Walker (Fast). Compiled once with the csc.exe that ships with
// Windows (.NET Framework 4, C# 5 syntax only). Starts in a few tens of milliseconds,
// unlike powershell.exe + Add-Type.
//
//   ww-helper list                 -> handle|title|processName|processPath|isTopMost per line
//   ww-helper switch <hwnd>
//   ww-helper minimize <hwnd>
//   ww-helper close <hwnd>
//   ww-helper move <hwnd> <x> <y> <w> <h>
//   ww-helper screens              -> device|primary|x|y|w|h per line (work area)
//   ww-helper icon <exePath> <outPng>
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

static class WwHelper
{
    delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    delegate bool MonitorEnumProc(IntPtr hMon, IntPtr hdc, ref RECT rc, IntPtr data);

    [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct MONITORINFOEX
    {
        public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szDevice;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct INPUT { public uint type; public KEYBDINPUT ki; public long pad; }
    [StructLayout(LayoutKind.Sequential)]
    struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }

    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int idx);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool attach);
    [DllImport("user32.dll")] static extern uint SendInput(uint n, INPUT[] inputs, int size);
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern bool MoveWindow(IntPtr h, int x, int y, int w, int ht, bool repaint);
    [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, MonitorEnumProc cb, IntPtr data);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr hMon, ref MONITORINFOEX mi);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int flags, StringBuilder sb, ref int size);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int value, int size);

    const int GWL_EXSTYLE = -20;
    const int WS_EX_TOOLWINDOW = 0x80;
    const int WS_EX_TOPMOST = 0x8;
    const int DWMWA_CLOAKED = 14;
    const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

    static int Main(string[] args)
    {
        try
        {
            Console.OutputEncoding = new UTF8Encoding(false);
            if (args.Length == 0) return 2;
            switch (args[0])
            {
                case "list": List(); return 0;
                case "switch": Switch(H(args[1])); return 0;
                case "minimize": ShowWindow(H(args[1]), 6); return 0;
                case "close": PostMessage(H(args[1]), 0x0010, IntPtr.Zero, IntPtr.Zero); return 0;
                case "move":
                {
                    IntPtr h = H(args[1]);
                    ShowWindow(h, 9);
                    MoveWindow(h, int.Parse(args[2]), int.Parse(args[3]), int.Parse(args[4]), int.Parse(args[5]), true);
                    return 0;
                }
                case "screens": Screens(); return 0;
                case "icon": return Icon(args[1], args[2]) ? 0 : 1;
            }
            return 2;
        }
        catch (Exception e)
        {
            Console.Error.WriteLine(e.Message);
            return 1;
        }
    }

    static IntPtr H(string s) { return new IntPtr(long.Parse(s)); }

    static string Clean(string s)
    {
        return s.Replace("|", " ").Replace("\r", " ").Replace("\n", " ");
    }

    static void List()
    {
        IntPtr shell = GetShellWindow();
        var paths = new Dictionary<uint, string>();
        var sbOut = new StringBuilder();
        EnumWindows(delegate (IntPtr h, IntPtr l)
        {
            if (h == shell || !IsWindowVisible(h)) return true;
            int len = GetWindowTextLength(h);
            if (len == 0) return true;
            int ex = GetWindowLong(h, GWL_EXSTYLE);
            if ((ex & WS_EX_TOOLWINDOW) != 0) return true;
            int cloaked;
            if (DwmGetWindowAttribute(h, DWMWA_CLOAKED, out cloaked, 4) == 0 && cloaked != 0) return true;

            var sb = new StringBuilder(len + 1);
            GetWindowText(h, sb, sb.Capacity);

            uint pid;
            GetWindowThreadProcessId(h, out pid);
            string path;
            if (!paths.TryGetValue(pid, out path))
            {
                path = ProcessPath(pid);
                paths[pid] = path;
            }
            string name = path.Length > 0 ? Path.GetFileNameWithoutExtension(path) : "";

            sbOut.Append(h.ToInt64()).Append('|').Append(Clean(sb.ToString())).Append('|')
                 .Append(name).Append('|').Append(Clean(path)).Append('|')
                 .Append((ex & WS_EX_TOPMOST) != 0 ? "1" : "0").Append('\n');
            return true;
        }, IntPtr.Zero);
        Console.Out.Write(sbOut.ToString());
    }

    static string ProcessPath(uint pid)
    {
        IntPtr hp = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
        if (hp == IntPtr.Zero) return "";
        try
        {
            var sb = new StringBuilder(1024);
            int size = sb.Capacity;
            return QueryFullProcessImageName(hp, 0, sb, ref size) ? sb.ToString(0, size) : "";
        }
        finally { CloseHandle(hp); }
    }

    // Same approach as Annotate's ForceForeground: join the foreground thread's input
    // queue so Windows lets us change focus, then fall back to a synthetic Alt press.
    static void Switch(IntPtr h)
    {
        if (IsIconic(h)) ShowWindow(h, 9);
        IntPtr fg = GetForegroundWindow();
        uint dummy;
        uint fgThread = GetWindowThreadProcessId(fg, out dummy);
        uint me = GetCurrentThreadId();
        bool ok;
        if (fg != IntPtr.Zero && fgThread != me)
        {
            AttachThreadInput(me, fgThread, true);
            ok = SetForegroundWindow(h);
            BringWindowToTop(h);
            AttachThreadInput(me, fgThread, false);
        }
        else
        {
            ok = SetForegroundWindow(h);
        }
        if (!ok || GetForegroundWindow() != h)
        {
            var inputs = new INPUT[2];
            inputs[0].type = 1; inputs[0].ki.wVk = 0x12;
            inputs[1].type = 1; inputs[1].ki.wVk = 0x12; inputs[1].ki.dwFlags = 2;
            SendInput(2, inputs, Marshal.SizeOf(typeof(INPUT)));
            SetForegroundWindow(h);
            BringWindowToTop(h);
        }
    }

    static void Screens()
    {
        var sbOut = new StringBuilder();
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate (IntPtr hMon, IntPtr hdc, ref RECT rc, IntPtr data)
        {
            var mi = new MONITORINFOEX();
            mi.cbSize = Marshal.SizeOf(typeof(MONITORINFOEX));
            if (GetMonitorInfo(hMon, ref mi))
            {
                RECT w = mi.rcWork;
                sbOut.Append(mi.szDevice).Append('|').Append((mi.dwFlags & 1) != 0 ? "1" : "0").Append('|')
                     .Append(w.Left).Append('|').Append(w.Top).Append('|')
                     .Append(w.Right - w.Left).Append('|').Append(w.Bottom - w.Top).Append('\n');
            }
            return true;
        }, IntPtr.Zero);
        Console.Out.Write(sbOut.ToString());
    }

    static bool Icon(string exe, string outPng)
    {
        if (!File.Exists(exe)) return false;
        using (var icon = System.Drawing.Icon.ExtractAssociatedIcon(exe))
        {
            if (icon == null) return false;
            using (var bmp = icon.ToBitmap()) bmp.Save(outPng, ImageFormat.Png);
        }
        Console.Out.Write("OK");
        return true;
    }
}
