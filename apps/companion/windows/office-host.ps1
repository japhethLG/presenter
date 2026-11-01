# PowerPoint and Word for Presenter Companion on Windows (windows.js), through
# their COM objects: one PowerShell kept running, so the apps and the files open
# in them are kept between commands. A command is a line of JSON on stdin,
# {"id", "op", ...}; its answer a line on stdout, {"id", "ok", "result"} or
# {"id", "ok": false, "error"}. Files are known by their full path (the
# companion's own folder), never by name: the user may have a file of the same
# name open.
#
# It runs as the signed-in user, aware of each screen's scale (window sizes in
# pixels). It stops when stdin closes, or when the companion (-Parent) is gone.
param([int]$Parent = 0)
$ErrorActionPreference = "Stop"
[Console]::InputEncoding = [Text.Encoding]::UTF8
[Console]::OutputEncoding = [Text.Encoding]::UTF8

# The C# below compiled once, and kept (by its text's hash) in the companion's cache: PowerShell compiling it takes seconds.
function Use-Compiled([string]$name, [string]$source, [string[]]$refs = @()) {
  $dir = Join-Path $env:LOCALAPPDATA "Presenter Companion\cache"
  [void](New-Item -ItemType Directory -Force $dir)
  $sha = [Security.Cryptography.SHA256]::Create()
  $hash = ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($source))) -replace "-", "").Substring(0, 16)
  $dll = Join-Path $dir "$name-$hash.dll"
  if (-not (Test-Path $dll)) {
    $part = "$dll.$PID.part"
    Add-Type -TypeDefinition $source -ReferencedAssemblies $refs -OutputAssembly $part -OutputType Library
    Move-Item -Force $part $dll
  }
  Add-Type -Path $dll
}
$source = @"
using System; using System.Runtime.InteropServices; using System.Text;
// COM's "application busy" answered by waiting: a call PowerPoint or Word refuses while busy (starting, a dialog
// open) is tried again for up to 30 s, not failed at once (RPC_E_CALL_REJECTED). Never run twice: a refused call
// wasn't done.
[ComImport, Guid("00000016-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IOleMessageFilter {
  [PreserveSig] int HandleInComingCall(int callType, IntPtr caller, int tick, IntPtr info);
  [PreserveSig] int RetryRejectedCall(IntPtr callee, int tick, int rejectType);
  [PreserveSig] int MessagePending(IntPtr callee, int tick, int pendingType);
}
public class Patient : IOleMessageFilter {
  [DllImport("ole32.dll")] static extern int CoRegisterMessageFilter(IOleMessageFilter f, out IOleMessageFilter old);
  public static void Register() { IOleMessageFilter old; CoRegisterMessageFilter(new Patient(), out old); }
  public int HandleInComingCall(int callType, IntPtr caller, int tick, IntPtr info) { return 0; }
  public int RetryRejectedCall(IntPtr callee, int tick, int rejectType) { return tick < 30000 ? 250 : -1; }
  public int MessagePending(IntPtr callee, int tick, int pendingType) { return 2; }
}
public static class Win {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Rt, B; }
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr c);
  /** This process ended when `pid` (the companion) is gone, without closing stdin. */
  public static void Watch(int pid) {
    var t = new System.Threading.Thread(() => {
      for (;;) {
        System.Threading.Thread.Sleep(2000);
        try { if (System.Diagnostics.Process.GetProcessById(pid).HasExited) Environment.Exit(0); } catch { Environment.Exit(0); }
      }
    });
    t.IsBackground = true; t.Start();
  }
  [DllImport("user32.dll", EntryPoint="GetWindowLongPtrW")] static extern IntPtr GetLong(IntPtr h, int i);
  [DllImport("user32.dll", EntryPoint="SetWindowLongPtrW")] static extern IntPtr SetLong(IntPtr h, int i, IntPtr v);

  /** A visible window of process `pid` of class `cls` whose title has `text` and `also` in it. */
  public static IntPtr Find(uint pid, string cls, string text, string also) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, p) => {
      uint q; GetWindowThreadProcessId(h, out q);
      if (q != pid || !IsWindowVisible(h)) return true;
      var c = new StringBuilder(256); GetClassName(h, c, 256);
      var t = new StringBuilder(512); GetWindowText(h, t, 512);
      if (c.ToString() == cls && t.ToString().Contains(text) && t.ToString().Contains(also)) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  /** Out of the taskbar and Alt+Tab: a tool window. */
  public static void Tool(IntPtr h) {
    long ex = GetLong(h, -20).ToInt64();
    SetLong(h, -20, new IntPtr((ex | 0x80) & ~0x40000L));
  }
  /**
   * Restored, then sized for a client area of `w`×`h` pixels (as near as
   * Windows allows), and placed left of every screen, where nobody sees it and
   * the pointer can't go.
   */
  public static int[] Hide(IntPtr win, int w, int h) {
    ShowWindow(win, 9);
    R wr, cr; GetWindowRect(win, out wr); GetClientRect(win, out cr);
    int fw = (wr.Rt - wr.L) - cr.Rt, fh = (wr.B - wr.T) - cr.B;
    int left = GetSystemMetrics(76) - (w + fw) - 400, top = GetSystemMetrics(77);
    SetWindowPos(win, IntPtr.Zero, left, top, w + fw, h + fh, 0x14);
    GetClientRect(win, out cr);
    return new int[] { cr.Rt, cr.B };
  }
}
"@
Use-Compiled "office-host" $source

# sizes in pixels, on screens of any scale
[void][Win]::SetProcessDpiAwarenessContext([IntPtr]-4)
# the apps' busy moments waited out (PowerShell runs single-threaded, as COM's message filter needs)
[Patient]::Register()

$missing = [Type]::Missing
$apps = @{}
# the apps this started: quit once nothing of the user's or ours is open in them
$started = @{}

function App($kind, [bool]$start = $true) {
  $prog = if ($kind -eq "docx") { "Word.Application" } else { "PowerPoint.Application" }
  $proc = if ($kind -eq "docx") { "WINWORD" } else { "POWERPNT" }
  if ($apps[$kind]) {
    try { [void]$apps[$kind].Name; return $apps[$kind] } catch { $apps.Remove($kind) }
  }
  # one this quit still going: gone first (a file opened in it would go with it)
  if ($quit[$kind]) { Wait-Process -Id $quit[$kind] -Timeout 20 -ErrorAction SilentlyContinue; $quit.Remove($kind) }
  $running = [bool](Get-Process $proc -ErrorAction SilentlyContinue)
  if (-not $running -and -not $start) { return $null }
  if ($running) {
    try { $apps[$kind] = [Runtime.InteropServices.Marshal]::GetActiveObject($prog) } catch { $apps[$kind] = New-Object -ComObject $prog }
  } else {
    $apps[$kind] = New-Object -ComObject $prog
    $started[$kind] = $true
  }
  if ($kind -eq "docx") { $apps[$kind].DisplayAlerts = 0 }
  return $apps[$kind]
}
# (a function's output is unrolled: an empty collection returned is $null; collections are used where they are got)
function Proc($kind) { Get-Process $(if ($kind -eq "docx") { "WINWORD" } else { "POWERPNT" }) -ErrorAction SilentlyContinue | Select-Object -First 1 }
# a file open in its app, by its full path (or a part of it, `key`); $null when it isn't
function Doc($kind, $key, [bool]$start = $false) {
  $a = App $kind $start
  if (-not $a) { return $null }
  if ($kind -eq "docx") { $all = $a.Documents } else { $all = $a.Presentations }
  foreach ($d in $all) { if ($d.FullName.ToLower().Contains($key.ToLower())) { return $d } }
  return $null
}
function Deck($path) {
  $p = Doc "pptx" $path $true
  if (-not $p) { throw "that presentation isn't open" }
  return $p
}
# a presentation's slideshow window, if it is showing
function ShowOf($p) {
  $a = App "pptx"
  foreach ($w in $a.SlideShowWindows) { if ($w.Presentation.FullName -eq $p.FullName) { return $w } }
  return $null
}
# Quit: the app quit once the command is done, when this started it and nothing is left open in it. Not during the
# command: what the command still holds of it (a presentation closed, its window) would keep it running, and a file
# opened in it while it quits goes with it.
$quitting = @{}
# the apps this quit, by kind: their process
$quit = @{}
function Quit($kind) { $quitting[$kind] = $true }
function QuitNow($kind) {
  $a = App $kind $false
  if (-not $a -or -not $started[$kind]) { return }
  $left = if ($kind -eq "docx") { $a.Documents.Count } else { $a.Presentations.Count + $a.SlideShowWindows.Count }
  if ($left -ne 0) { return }
  $p = Proc $kind
  $a.Quit()
  $apps.Remove($kind); $started.Remove($kind)
  [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($a)
  $a = $null
  [GC]::Collect(); [GC]::WaitForPendingFinalizers(); [GC]::Collect()
  # gone before the next command (else that would find it still running, and use it)
  if ($p) { $quit[$kind] = $p.Id; $p | Wait-Process -Timeout 15 -ErrorAction SilentlyContinue }
}
function ExportPdf($kind, $d, $out) {
  if ($kind -eq "docx") { $d.ExportAsFixedFormat($out, 17) } else { $d.SaveCopyAs($out, 32) }
}
# where its show is: its slide (1, the first shown), its clicks, whether it has ended; during a transition PowerPoint says 0: asked again
function State($p) {
  $w = ShowOf $p
  if (-not $w) { return @{ slide = 0; done = $true } }
  $v = $w.View
  for ($i = 0; $i -lt 20; $i++) {
    $at = $v.CurrentShowPosition
    if ($at -gt 0 -or $v.State -eq 5) { break }
    Start-Sleep -Milliseconds 50
  }
  $click = 0; $clicks = 0
  try { $click = $v.GetClickIndex(); $clicks = $v.GetClickCount() } catch {}
  return @{ slide = $at; done = ($v.State -eq 5); click = $click; clicks = $clicks }
}

function Run($m) {
  switch ($m.op) {
    "ping" { return @{ pong = $true } }
    "installed" {
      $r = @{}
      foreach ($k in @("pptx", "docx")) {
        $prog = if ($k -eq "docx") { "Word.Application" } else { "PowerPoint.Application" }
        $r[$k] = [bool](Get-Item "Registry::HKEY_CLASSES_ROOT\$prog\CurVer" -ErrorAction SilentlyContinue)
      }
      return $r
    }

    # ---- PowerPoint's slideshows (windows.js powerpoint)
    "ppt.open" {
      $p = Doc "pptx" $m.path $true
      # without a window of its own: nothing to see but its slideshow, unseen too
      if (-not $p) { $p = (App "pptx").Presentations.Open($m.path, 0, 0, 0) }
      return @{ slides = $p.Slides.Count }
    }
    "ppt.pdf" { ExportPdf "pptx" (Deck $m.path) $m.out; return @{} }
    "ppt.show" {
      $p = Deck $m.path
      $w = ShowOf $p
      if (-not $w) {
        $s = $p.SlideShowSettings
        $s.ShowType = 2            # browsed by an individual: a window of its own, taking no focus
        $s.ShowScrollbar = 0
        $s.AdvanceMode = 1         # on clicks alone
        $s.LoopUntilStopped = 0
        $s.RangeType = 1           # all of it: any slide can be gone to
        $w = $s.Run()
        Start-Sleep -Milliseconds 300
      }
      $pp = Proc "pptx"
      $title = [IO.Path]::GetFileNameWithoutExtension($m.path)
      $h = [IntPtr]::Zero
      for ($i = 0; $i -lt 40 -and $h -eq [IntPtr]::Zero; $i++) { $h = [Win]::Find([uint32]$pp.Id, "PPTFrameClass", "Slide Show", $title); if ($h -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 50 } }
      if ($h -eq [IntPtr]::Zero) { throw "PowerPoint's slideshow window can't be found" }
      [Win]::Tool($h)
      $size = [Win]::Hide($h, [int]$m.width, [int]$m.height)
      if ($m.start -gt 1) { $w.View.GotoSlide([int]$m.start); Start-Sleep -Milliseconds 100 }
      return @{ hwnd = $h.ToInt64(); width = $size[0]; height = $size[1]; state = (State $p) }
    }
    "ppt.step" {
      $p = Deck $m.path
      $w = ShowOf $p
      if (-not $w) { throw "its slideshow isn't running" }
      if ($m.action -eq "prev") { $w.View.Previous() } else { $w.View.Next() }
      return State $p
    }
    "ppt.goto" {
      $p = Deck $m.path
      $w = ShowOf $p
      if (-not $w) { throw "its slideshow isn't running" }
      $w.View.GotoSlide([int]$m.slide)
      return State $p
    }
    "ppt.state" { return State (Deck $m.path) }
    "ppt.stop" { $p = Deck $m.path; $w = ShowOf $p; if ($w) { $w.View.Exit() }; return @{} }
    "ppt.close" {
      $p = Doc "pptx" $m.path
      # (its show ended, what was got of it no longer answers: got again)
      if ($p) { $w = ShowOf $p; if ($w) { $w.View.Exit(); $w = $null; $p = Doc "pptx" $m.path }; if ($p) { $p.Close() } }
      $p = $null
      Quit "pptx"
      return @{}
    }

    # ---- files edited in their app, and drawn by it (windows.js editing)
    "office.convert" {
      $d = if ($m.kind -eq "docx") {
        # read-only, unseen, not in the recent files
        (App "docx").Documents.Open($m.path, $false, $true, $false, $missing, $missing, $missing, $missing, $missing, $missing, $missing, $false)
      } else { (App "pptx").Presentations.Open($m.path, -1, 0, 0) }
      try { ExportPdf $m.kind $d $m.out } finally { if ($m.kind -eq "docx") { $d.Close(0) } else { $d.Close() } }
      Quit $m.kind
      return @{}
    }
    "office.edit" {
      $a = App $m.kind
      if ($m.kind -eq "docx") {
        $a.Visible = $true
        $d = $a.Documents.Open($m.path)
        $d.Activate()
        $a.Activate()
      } else {
        $d = $a.Presentations.Open($m.path, 0, 0, -1)
        $d.Windows.Item(1).Activate()
      }
      return @{}
    }
    "office.isOpen" { return @{ open = [bool](Doc $m.kind $m.key) } }
    "office.pdf" {
      $d = Doc $m.kind $m.key
      if (-not $d) { throw "it isn't open" }
      ExportPdf $m.kind $d $m.out
      return @{}
    }
    "office.done" {
      # closed as the user would (its window's close): the app asks about changes not saved itself, and this goes on
      $d = Doc $m.kind $m.key
      if (-not $d) { return @{ open = $false } }
      if ($d.Saved) {
        if ($m.kind -eq "docx") { $d.Close(0) } else { $d.Close() }
        Quit $m.kind
        return @{ open = $false }
      }
      if ($m.kind -eq "docx") { $d.Activate(); $h = [IntPtr]$d.ActiveWindow.Hwnd } else { $d.Windows.Item(1).Activate(); Start-Sleep -Milliseconds 200; $h = [Win]::GetForegroundWindow() }
      [void][Win]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero)
      return @{ open = $true }
    }
    "office.quit" { Quit $m.kind; return @{} }
    default { throw "no such command: $($m.op)" }
  }
}

# the companion gone without closing stdin: this goes too
if ($Parent) { [Win]::Watch($Parent) }

[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()
while ($null -ne ($line = [Console]::In.ReadLine())) {
  if (-not $line.Trim()) { continue }
  $id = $null
  try {
    $m = $line | ConvertFrom-Json
    $id = $m.id
    $result = Run $m
    $answer = @{ id = $id; ok = $true; result = $result }
  } catch {
    $answer = @{ id = $id; ok = $false; error = $_.Exception.Message }
  }
  foreach ($kind in @($quitting.Keys)) { try { QuitNow $kind } catch {} }
  $quitting.Clear()
  [Console]::Out.WriteLine(($answer | ConvertTo-Json -Compress -Depth 6))
  [Console]::Out.Flush()
}
