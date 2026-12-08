// Standalone test installer. Built with the .NET Framework compiler included in Windows.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Windows.Forms;
using System.Xml;
using Microsoft.Win32;

internal static class Setup
{
    const string BundleId = "com.subliflow.designer";
#if ILLUSTRATOR_2026_PILOT
    const string IllustratorName = "Illustrator 2026";
    const string HostRange = "[30.0,30.99]";
    const string CepRuntime = "12.0";
    const string CepMajor = "12";
#elif ILLUSTRATOR_2023_PILOT
    const string IllustratorName = "Illustrator 2023";
    const string HostRange = "[27.0,27.99]";
    const string CepRuntime = "11.0";
    const string CepMajor = "11";
#else
    const string IllustratorName = "Illustrator CC 2017";
    const string CepMajor = "7";
#endif
    const string DebugKey = @"Software\Adobe\CSXS." + CepMajor;
    static readonly string Version = Assembly.GetExecutingAssembly().GetName().Version.ToString(3);

    [STAThread]
    static int Main(string[] args)
    {
        if (args.Length == 2 && args[0] == "--self-test")
        {
            try { SelfTest(args[1]); return 0; }
            catch (Exception e) { File.WriteAllText(args[1], "ERROR: " + e.ToString()); return 1; }
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new InstallerForm());
        return 0;
    }

    static string Digest(string path)
    {
        using (var sha = SHA256.Create())
        using (var file = File.OpenRead(path))
            return BitConverter.ToString(sha.ComputeHash(file)).Replace("-", "").ToLowerInvariant();
    }

    static void ExtractVerified(string target)
    {
        string prefix = Path.GetFullPath(target) + Path.DirectorySeparatorChar;
        Directory.CreateDirectory(target);
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Read))
        {
            foreach (var entry in zip.Entries)
            {
                string path = Path.GetFullPath(Path.Combine(target, entry.FullName));
                if (!path.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) throw new Exception("Ruta inválida en el paquete.");
                if (entry.FullName.EndsWith("/")) { Directory.CreateDirectory(path); continue; }
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                using (var input = entry.Open())
                using (var output = new FileStream(path, FileMode.CreateNew)) input.CopyTo(output);
            }
        }
        string[] manifest = File.ReadAllLines(Path.Combine(target, "package-manifest.txt"));
        foreach (string line in manifest)
        {
            string path = Path.GetFullPath(Path.Combine(target, line.Substring(66).Replace('/', Path.DirectorySeparatorChar)));
            if (!path.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) || Digest(path) != line.Substring(0, 64))
                throw new Exception("El paquete está incompleto o dañado.");
        }
        if (Directory.GetFiles(target, "*", SearchOption.AllDirectories).Length != manifest.Length + 1)
            throw new Exception("El paquete contiene archivos no previstos.");
        var xml = new XmlDocument(); xml.XmlResolver = null;
        xml.Load(Path.Combine(target, "CSXS", "manifest.xml"));
        if (xml.DocumentElement.GetAttribute("ExtensionBundleId") != BundleId || xml.DocumentElement.GetAttribute("ExtensionBundleVersion") != Version)
            throw new Exception("La versión del paquete no coincide con el instalador.");
#if ILLUSTRATOR_2026_PILOT || ILLUSTRATOR_2023_PILOT
        var host = xml.SelectSingleNode("/ExtensionManifest/ExecutionEnvironment/HostList/Host[@Name='ILST']/@Version");
        var runtime = xml.SelectSingleNode("/ExtensionManifest/ExecutionEnvironment/RequiredRuntimeList/RequiredRuntime[@Name='CSXS']/@Version");
        if (host == null || host.Value != HostRange || runtime == null || runtime.Value != CepRuntime)
            throw new Exception("El manifiesto del panel no corresponde al piloto de " + IllustratorName + " / CEP " + CepMajor + ".");
#endif
    }

    // The production caller supplies fixed per-user paths; the test caller uses its own temporary root.
    static string Install(string destination, string home, bool register)
    {
        Directory.CreateDirectory(home);
        string stage = Path.Combine(home, "pending-" + Guid.NewGuid().ToString("N"));
        string backup = Path.Combine(home, "backups", DateTime.UtcNow.ToString("yyyyMMdd-HHmmss") + "-" + Guid.NewGuid().ToString("N"));
        bool movedOld = false, installed = false, settingChanged = false;
        object prior = null; RegistryValueKind priorKind = RegistryValueKind.String;
        try
        {
            ExtractVerified(stage);
            if (Directory.Exists(destination))
            {
                if ((File.GetAttributes(destination) & FileAttributes.ReparsePoint) != 0) throw new Exception("La carpeta instalada es un enlace. Revisa la instalación existente.");
                var old = new XmlDocument(); old.XmlResolver = null;
                old.Load(Path.Combine(destination, "CSXS", "manifest.xml"));
                if (old.DocumentElement.GetAttribute("ExtensionBundleId") != BundleId) throw new Exception("La carpeta de destino contiene otra extensión.");
                if (new System.Version(old.DocumentElement.GetAttribute("ExtensionBundleVersion")) > new System.Version(Version))
                    throw new Exception("Ya tienes una versión más reciente instalada.");
            }
            if (register)
            {
                using (var key = Registry.CurrentUser.OpenSubKey(DebugKey))
                {
                    if (key != null) { prior = key.GetValue("PlayerDebugMode"); if (prior != null) priorKind = key.GetValueKind("PlayerDebugMode"); }
                }
            }
            Directory.CreateDirectory(backup);
            if (register) File.WriteAllText(Path.Combine(backup, "CEP-debug-previo.txt"), prior == null ? "PlayerDebugMode no existía." : priorKind + ": " + Convert.ToString(prior));
#if ILLUSTRATOR_2026_PILOT || ILLUSTRATOR_2023_PILOT
            if (register) File.WriteAllText(Path.Combine(backup, "CEP-registro.txt"), "HKEY_CURRENT_USER\\" + DebugKey);
#endif
            if (Directory.Exists(destination)) { Directory.Move(destination, Path.Combine(backup, "extension")); movedOld = true; }
            Directory.CreateDirectory(Path.GetDirectoryName(destination));
            Directory.Move(stage, destination); installed = true;
            if (register)
            {
                using (var key = Registry.CurrentUser.CreateSubKey(DebugKey)) { key.SetValue("PlayerDebugMode", "1", RegistryValueKind.String); settingChanged = true; }
            }
            return backup;
        }
        catch
        {
            if (settingChanged) using (var key = Registry.CurrentUser.CreateSubKey(DebugKey))
            { if (prior == null) key.DeleteValue("PlayerDebugMode", false); else key.SetValue("PlayerDebugMode", prior, priorKind); }
            if (installed) Directory.Move(destination, stage);
            if (movedOld) Directory.Move(Path.Combine(backup, "extension"), destination);
            throw;
        }
        finally
        {
            // Only this installation's newly created staging directory is removed.
            if (Directory.Exists(stage)) Directory.Delete(stage, true);
        }
    }

    static void SelfTest(string report)
    {
        string root = Path.Combine(Path.GetTempPath(), "SublimRebirth-installer-test-" + Guid.NewGuid().ToString("N"));
        string destination = Path.Combine(root, "extensions", BundleId), home = Path.Combine(root, "installer");
        try
        {
            Install(destination, home, false);
            string manifest = Digest(Path.Combine(destination, "package-manifest.txt"));
            File.WriteAllText(Path.Combine(destination, "previous-installation.txt"), "keep previous installation");
            string backup = Install(destination, home, false);
            if (Digest(Path.Combine(destination, "package-manifest.txt")) != manifest || !File.Exists(Path.Combine(backup, "extension", "previous-installation.txt")) || File.Exists(Path.Combine(destination, "previous-installation.txt")))
                throw new Exception("La actualización no conservó correctamente la versión anterior.");
            if (Directory.GetDirectories(home, "pending-*").Length != 0) throw new Exception("Quedó una instalación temporal.");
            File.WriteAllText(Path.Combine(destination, "CSXS", "manifest.xml"), "<ExtensionManifest ExtensionBundleId='other.product' ExtensionBundleVersion='1.0.0'/>");
            bool refused = false; try { Install(destination, home, false); } catch { refused = true; }
            if (!refused || !File.ReadAllText(Path.Combine(destination, "CSXS", "manifest.xml")).Contains("other.product")) throw new Exception("Se reemplazó una carpeta ajena.");
            File.WriteAllText(report, "OK: SHA-256 de todos los archivos, versión, instalación limpia, actualización con respaldo, rechazo de otra extensión y limpieza temporal.\r\nRegistro y extensión reales sin cambios.\r\n", Encoding.UTF8);
#if ILLUSTRATOR_2026_PILOT || ILLUSTRATOR_2023_PILOT
            File.AppendAllText(report, "Target: " + IllustratorName + " | ILST " + HostRange + " | CSXS " + CepRuntime + " | " + DebugKey + "\r\n", Encoding.UTF8);
#endif
        }
        finally { if (Directory.Exists(root)) Directory.Delete(root, true); }
    }

    sealed class InstallerForm : Form
    {
        readonly Label status = new Label();
        readonly Button install = new Button();
        readonly Button close = new Button();
        internal InstallerForm()
        {
            Text = "SublimRebirth · Instalador de pruebas";
            ClientSize = new Size(530, 335); FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(20,21,23); ForeColor = Color.WhiteSmoke;
            Font = new Font("Segoe UI", 10); AutoScaleMode = AutoScaleMode.Dpi;
            var title = new Label { Text = "SublimRebirth", Font = new Font("Segoe UI", 24, FontStyle.Bold), Location = new Point(24, 18), Size = new Size(470, 46) };
            var version = new Label { Text = "v" + Version + "  /  WINDOWS · " + IllustratorName.ToUpperInvariant(), ForeColor = Color.FromArgb(255,107,0), Location = new Point(26, 70), Size = new Size(480, 25), Font = new Font("Consolas", 10) };
            status.Text = "Cierra Illustrator antes de instalar.\r\n\r\nSe instalará el panel para tu usuario y se habilitará el modo de pruebas CEP " + CepMajor + ". La versión anterior se respaldará.\r\n\r\nActiva tu licencia desde el panel en esta computadora.";
            status.Location = new Point(26, 108); status.Size = new Size(475, 145);
            install.Text = "Instalar"; install.Location = new Point(266, 273); install.Size = new Size(110, 36);
            install.FlatStyle = FlatStyle.Flat; install.BackColor = Color.FromArgb(255,107,0); install.ForeColor = Color.Black; install.Font = new Font(Font, FontStyle.Bold);
            close.Text = "Cerrar"; close.Location = new Point(388, 273); close.Size = new Size(110, 36); close.FlatStyle = FlatStyle.Flat;
            close.Click += delegate { Close(); }; CancelButton = close; AcceptButton = install;
            install.Click += delegate
            {
                if (Process.GetProcessesByName("Illustrator").Length != 0) { MessageBox.Show(this, "Guarda tu trabajo y cierra Illustrator. Después pulsa Instalar otra vez.", Text, MessageBoxButtons.OK, MessageBoxIcon.Information); return; }
                install.Enabled = false;
                try
                {
                    string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                    Install(Path.Combine(appData, "Adobe", "CEP", "extensions", BundleId), Path.Combine(appData, "SublimRebirth", "installer"), true);
                    status.Text = "Instalación completada.\r\n\r\n1. Abre " + IllustratorName + ".\r\n2. Ve a Ventana > Extensiones > SUBLIMREBIRTH · Diseños.\r\n3. Activa tu licencia y abre tu plantilla AI.";
                    status.ForeColor = Color.FromArgb(165,222,188); close.Focus();
                }
                catch (Exception e) { status.Text = "No se pudo instalar.\r\n\r\n" + e.Message; status.ForeColor = Color.FromArgb(255,179,191); install.Enabled = true; }
            };
            Controls.AddRange(new Control[] { title, version, status, install, close });
        }
    }
}
