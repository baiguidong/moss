// Built with the .NET Framework compiler supplied by Windows. The root executable
// stays at the same path while Electron and its DLLs live in version directories.
using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using Microsoft.Win32;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Moss")]
[assembly: AssemblyProduct("Moss")]
class MossLauncher {
  static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
  static readonly string Current = Path.Combine(Root, "moss-current");
  static string Exe(string version) {
    if (!Regex.IsMatch(version, @"^\d+\.\d+\.\d+$")) throw new IOException("Invalid Moss version.");
    return Path.Combine(Root, "versions", version, "Moss.exe");
  }
  static string Quote(string value) {
    return "\"" + Regex.Replace(value, "(\\\\*)(\u0022|$)", m =>
      new string('\\', m.Groups[1].Length * 2) + (m.Groups[2].Length == 0 ? "" : "\\\"")) + "\"";
  }
  static Process Start(string version, string[] args, string token, bool rollback = false) {
    var info = new ProcessStartInfo(Exe(version), String.Join(" ", args.Select(Quote))) { UseShellExecute = false };
    info.EnvironmentVariables.Remove("MOSS_SWITCH_VERSION");
    info.EnvironmentVariables.Remove("MOSS_SWITCH_PID");
    info.EnvironmentVariables.Remove("MOSS_UPDATE_HEALTH");
    info.EnvironmentVariables.Remove("MOSS_UPDATE_ROLLBACK");
    if (token != null) info.EnvironmentVariables["MOSS_UPDATE_HEALTH"] = token;
    if (rollback) info.EnvironmentVariables["MOSS_UPDATE_ROLLBACK"] = "1";
    return Process.Start(info);
  }
  static void Commit(string version) {
    var temp = Current + "." + Guid.NewGuid().ToString("N");
    File.WriteAllText(temp, version);
    File.Replace(temp, Current, null);
  }
  static void UpdateRegistration(string version) {
    const string uninstall = @"Software\Microsoft\Windows\CurrentVersion\Uninstall";
    foreach (var hive in new[] { Registry.CurrentUser, Registry.LocalMachine }) {
      using (var keys = hive.OpenSubKey(uninstall)) {
        if (keys == null) continue;
        foreach (string name in keys.GetSubKeyNames()) {
          using (var key = keys.OpenSubKey(name)) {
            if (key == null || !String.Equals(Convert.ToString(key.GetValue("InstallLocation")).TrimEnd('\\'), Root.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase)) continue;
          }
          using (var key = keys.OpenSubKey(name, true)) key.SetValue("DisplayVersion", version);
          return;
        }
      }
    }
  }
  [STAThread]
  static int Main(string[] args) {
    try {
      string target = Environment.GetEnvironmentVariable("MOSS_SWITCH_VERSION");
      string id = BitConverter.ToString(SHA256.Create().ComputeHash(Encoding.UTF8.GetBytes(Root.ToUpperInvariant()))).Replace("-", "");
      using (var mutex = new Mutex(false, @"Local\MossUpdate-" + id)) {
        bool owned;
        try { owned = mutex.WaitOne(0); } catch (AbandonedMutexException) { owned = true; }
        if (!owned) return 0; // The switch owner already displays the update window.
        string current = File.ReadAllText(Current).Trim();
        if (target == null) {
          Start(current, args, null);
          return 0;
        }
        Exe(target);
        using (var form = new Form { Text = "Moss", Width = 340, Height = 100, StartPosition = FormStartPosition.CenterScreen,
          FormBorderStyle = FormBorderStyle.FixedDialog, ControlBox = false }) {
          form.Controls.Add(new Label { Text = "正在打开新版 Moss…", Dock = DockStyle.Fill, TextAlign = System.Drawing.ContentAlignment.MiddleCenter });
          form.Show();
          int parentId = Int32.Parse(Environment.GetEnvironmentVariable("MOSS_SWITCH_PID"));
          var wait = Stopwatch.StartNew();
          try {
            using (var parent = Process.GetProcessById(parentId)) {
              while (!parent.WaitForExit(50)) {
                Application.DoEvents();
                if (wait.ElapsedMilliseconds > 30000) throw new IOException("Moss 尚未退出，请稍后重试。");
              }
            }
          } catch (ArgumentException) { /* The parent already exited. */ }
          if (File.ReadAllText(Current).Trim() != current) throw new IOException("安装位置已发生变化，请重新打开 Moss。");
          string token = Guid.NewGuid().ToString("N");
          string ack = Path.Combine(Root, "versions", target, ".ready-" + token);
          Process next;
          try { next = Start(target, args, token); }
          catch (System.ComponentModel.Win32Exception) { Start(current, args, null, true); return 1; }
          using (var app = next) {
            wait.Restart();
            while (!File.Exists(ack)) {
              Application.DoEvents();
              if (app.WaitForExit(80)) {
                Start(current, args, null, true);
                return 1;
              }
              if (wait.ElapsedMilliseconds > 120000) {
                app.CloseMainWindow();
                if (!app.WaitForExit(5000)) app.Kill();
                if (!app.WaitForExit(5000)) throw new IOException("新版仍在运行，已保留原版本。");
                Start(current, args, null, true);
                return 1;
              }
            }
            Commit(target);
            File.Delete(ack);
            try { UpdateRegistration(target); } catch (System.Security.SecurityException) { /* Managed by administrator. */ }
            catch (UnauthorizedAccessException) { /* Managed by administrator. */ }
            // Bound retained versions to current and previous. Only remove
            // directories that Moss itself prepared, under this installation.
            foreach (string dir in Directory.GetDirectories(Path.Combine(Root, "versions"))) {
              string name = Path.GetFileName(dir);
              Version previous;
              if (!Version.TryParse(name, out previous) || previous >= new Version(current) || name == target || !File.Exists(Path.Combine(dir, ".moss-prepared"))) continue;
              if (!Regex.IsMatch(name, @"^\d+\.\d+\.\d+$") || (File.GetAttributes(dir) & FileAttributes.ReparsePoint) != 0) continue;
              try { Directory.Delete(dir, true); } catch (IOException) { /* Another profile may still be running. */ }
              catch (UnauthorizedAccessException) { /* Retry on a later update. */ }
            }
          }
        }
      }
      return 0;
    } catch (Exception error) {
      MessageBox.Show(error.Message, "Moss", MessageBoxButtons.OK, MessageBoxIcon.Warning);
      return 1;
    }
  }
}
