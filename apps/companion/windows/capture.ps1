# Pictures of PowerPoint's slideshow window for Presenter Companion on Windows
# (capture.js), as capture-window does on a Mac: each picture to stdout as a
# 4-byte big-endian length, then a JPEG, -Width x -Height, of the slide in
# the window's client area (16:9, centred). PrintWindow draws the window as
# its app does (DirectX too), wherever it is (off every screen) and whatever
# covers it, without the pointer. A picture the same as the one before isn't
# sent. It stops when the window is gone, stdin closes, or -Parent is gone.
param([long]$Hwnd, [int]$Width = 1920, [int]$Height = 1080, [int]$Fps = 30, [int]$Parent = 0)
$ErrorActionPreference = "Stop"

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
using System; using System.Drawing; using System.Drawing.Drawing2D; using System.Drawing.Imaging; using System.IO;
using System.Runtime.InteropServices; using System.Security.Cryptography; using System.Threading;
public static class Capture {
  [StructLayout(LayoutKind.Sequential)] struct R { public int L, T, Rt, B; }
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);

  public static void Run(IntPtr win, int width, int height, int fps, int parent) {
    SetProcessDpiAwarenessContext(new IntPtr(-4));
    var output = Console.OpenStandardOutput();
    var jpeg = Array.Find(ImageCodecInfo.GetImageEncoders(), e => e.MimeType == "image/jpeg");
    var quality = new EncoderParameters(1);
    quality.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 85L);
    var frame = new Bitmap(width, height, PixelFormat.Format24bppRgb);
    var md5 = MD5.Create();
    string last = null;
    var wait = TimeSpan.FromMilliseconds(1000.0 / fps);
    var clock = System.Diagnostics.Stopwatch.StartNew();
    long checkedParent = 0;
    while (IsWindow(win)) {
      var started = clock.Elapsed;
      if (parent != 0 && clock.ElapsedMilliseconds - checkedParent > 2000) {
        checkedParent = clock.ElapsedMilliseconds;
        try { if (System.Diagnostics.Process.GetProcessById(parent).HasExited) return; } catch { return; }
      }
      R r; GetClientRect(win, out r);
      int cw = r.Rt - r.L, ch = r.B - r.T;
      if (cw > 0 && ch > 0) {
        using (var whole = new Bitmap(cw, ch, PixelFormat.Format32bppRgb)) {
          using (var g = Graphics.FromImage(whole)) { var dc = g.GetHdc(); PrintWindow(win, dc, 3); g.ReleaseHdc(dc); }
          // the slide: as wide as the window, 16:9, centred (black above and below it, or at its sides)
          int sw = cw, sh = cw * height / width;
          if (sh > ch) { sh = ch; sw = ch * width / height; }
          using (var g = Graphics.FromImage(frame)) {
            g.InterpolationMode = (sw == width) ? InterpolationMode.NearestNeighbor : InterpolationMode.HighQualityBilinear;
            g.DrawImage(whole, new Rectangle(0, 0, width, height), new Rectangle((cw - sw) / 2, (ch - sh) / 2, sw, sh), GraphicsUnit.Pixel);
          }
        }
        using (var ms = new MemoryStream()) {
          frame.Save(ms, jpeg, quality);
          var bytes = ms.ToArray();
          var hash = Convert.ToBase64String(md5.ComputeHash(bytes));
          if (hash != last) {
            last = hash;
            var n = bytes.Length;
            output.Write(new byte[] { (byte)(n >> 24), (byte)(n >> 16), (byte)(n >> 8), (byte)n }, 0, 4);
            output.Write(bytes, 0, n);
            output.Flush();
          }
        }
      }
      var left = wait - (clock.Elapsed - started);
      if (left > TimeSpan.Zero) Thread.Sleep(left);
    }
  }
}
"@
Use-Compiled "capture" $source @("System.Drawing")

[Capture]::Run([IntPtr]$Hwnd, $Width, $Height, $Fps, $Parent)
