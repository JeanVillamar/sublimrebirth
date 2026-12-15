// Standalone test installer. Built with the .NET Framework compiler included in Windows.
using System;
using System.Diagnostics;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Threading;
using System.Text;
using System.Windows.Forms;
using System.Xml;
using Microsoft.Win32;

internal static class Setup
{
    const string BundleId = "com.subliflow.designer";
#if ILLUSTRATOR_UNIVERSAL
    const string IllustratorName = "Illustrator 2017–2026";
    const string HostRange = "[21.0,30.99]";
    const string CepRuntime = "7.0";
    const string CepMajor = "7–12";
    static readonly string[] CepVersions = { "7", "8", "9", "10", "11", "12" };
#elif ILLUSTRATOR_2026_PILOT
    const string IllustratorName = "Illustrator 2026";
    const string HostRange = "[30.0,30.99]";
    const string CepRuntime = "12.0";
    const string CepMajor = "12";
#elif ILLUSTRATOR_2023_PILOT
    const string IllustratorName = "Illustrator 2023";
    const string HostRange = "[27.0,27.99]";
    const string CepRuntime = "11.0";
    const string CepMajor = "11";
#elif ILLUSTRATOR_2019_PILOT
    const string IllustratorName = "Illustrator CC 2019";
    const string HostRange = "[23.0,23.99]";
    const string CepRuntime = "9.0";
    const string CepMajor = "9";
#else
    const string IllustratorName = "Illustrator CC 2017";
    const string CepMajor = "7";
#endif
#if !ILLUSTRATOR_UNIVERSAL
    static readonly string[] CepVersions = { CepMajor };
#endif
    const string RegistryPath = @"Software\Adobe";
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
#if ILLUSTRATOR_2026_PILOT || ILLUSTRATOR_2023_PILOT || ILLUSTRATOR_2019_PILOT || ILLUSTRATOR_UNIVERSAL
        var host = xml.SelectSingleNode("/ExtensionManifest/ExecutionEnvironment/HostList/Host[@Name='ILST']/@Version");
        var runtime = xml.SelectSingleNode("/ExtensionManifest/ExecutionEnvironment/RequiredRuntimeList/RequiredRuntime[@Name='CSXS']/@Version");
        if (host == null || host.Value != HostRange || runtime == null || runtime.Value != CepRuntime)
            throw new Exception("El manifiesto del panel no corresponde al instalador de " + IllustratorName + " / CEP " + CepMajor + ".");
#endif
    }

    // The production caller supplies fixed per-user paths; the test caller uses its own temporary root.
    static string Install(string destination, string home, string registryPath)
    {
        Directory.CreateDirectory(home);
        string stage = Path.Combine(home, "pending-" + Guid.NewGuid().ToString("N"));
        string backup = Path.Combine(home, "backups", DateTime.UtcNow.ToString("yyyyMMdd-HHmmss") + "-" + Guid.NewGuid().ToString("N"));
        bool movedOld = false, installed = false;
        var settings = new List<CepSetting>();
        int appliedSettings = 0;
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
            Directory.CreateDirectory(backup);
            if (registryPath != null)
            {
                var priorValues = new List<string>();
                var paths = new List<string>();
                foreach (string version in CepVersions)
                {
                    var setting = new CepSetting(registryPath + @"\CSXS." + version);
                    settings.Add(setting);
                    priorValues.Add(setting.Path + ": " + setting.Describe());
                    paths.Add(@"HKEY_CURRENT_USER\" + setting.Path);
                }
                File.WriteAllLines(Path.Combine(backup, "CEP-debug-previo.txt"), priorValues.ToArray());
                File.WriteAllLines(Path.Combine(backup, "CEP-registro.txt"), paths.ToArray());
            }
            foreach (var setting in settings)
            {
                appliedSettings++;
                setting.Enable();
            }
            if (Directory.Exists(destination)) { Directory.Move(destination, Path.Combine(backup, "extension")); movedOld = true; }
            Directory.CreateDirectory(Path.GetDirectoryName(destination));
            Directory.Move(stage, destination); installed = true;
            return backup;
        }
        catch (Exception failure)
        {
            var errors = new List<Exception> { failure };
            for (int i = appliedSettings - 1; i >= 0; i--)
                try { settings[i].Restore(); } catch (Exception e) { errors.Add(e); }
            try
            {
                if (installed) Directory.Move(destination, stage);
                if (movedOld) Directory.Move(Path.Combine(backup, "extension"), destination);
            }
            catch (Exception e) { errors.Add(e); }
            if (errors.Count > 1) throw new AggregateException("La restauración fue parcial. Revisa el respaldo en " + backup, errors);
            throw;
        }
        finally
        {
            // Only this installation's newly created staging directory is removed.
            if (Directory.Exists(stage)) Directory.Delete(stage, true);
        }
    }

    sealed class CepSetting
    {
        const string ValueName = "PlayerDebugMode";
        internal readonly string Path;
        readonly object prior;
        readonly RegistryValueKind kind;

        internal CepSetting(string path)
        {
            Path = path;
            using (var key = Registry.CurrentUser.OpenSubKey(path))
            {
                if (key == null) return;
                prior = key.GetValue(ValueName, null, RegistryValueOptions.DoNotExpandEnvironmentNames);
                if (prior != null) kind = key.GetValueKind(ValueName);
            }
        }

        internal string Describe()
        {
            return prior == null ? "PlayerDebugMode no existía." : kind + ": " + Convert.ToString(prior);
        }

        internal void Enable()
        {
            using (var key = Registry.CurrentUser.CreateSubKey(Path))
                key.SetValue(ValueName, "1", RegistryValueKind.String);
        }

        internal void Restore()
        {
            using (var key = Registry.CurrentUser.OpenSubKey(Path, true))
            {
                if (key == null) return;
                if (prior == null) key.DeleteValue(ValueName, false);
                else key.SetValue(ValueName, prior, kind);
            }
        }
    }

    static void SelfTest(string report)
    {
        string root = Path.Combine(Path.GetTempPath(), "SublimRebirth-installer-test-" + Guid.NewGuid().ToString("N"));
        string destination = Path.Combine(root, "extensions", BundleId), home = Path.Combine(root, "installer");
        try
        {
            Install(destination, home, null);
            string manifest = Digest(Path.Combine(destination, "package-manifest.txt"));
            File.WriteAllText(Path.Combine(destination, "previous-installation.txt"), "keep previous installation");
            string backup = Install(destination, home, null);
            if (Digest(Path.Combine(destination, "package-manifest.txt")) != manifest || !File.Exists(Path.Combine(backup, "extension", "previous-installation.txt")) || File.Exists(Path.Combine(destination, "previous-installation.txt")))
                throw new Exception("La actualización no conservó correctamente la versión anterior.");
            if (Directory.GetDirectories(home, "pending-*").Length != 0) throw new Exception("Quedó una instalación temporal.");
            File.WriteAllText(Path.Combine(destination, "CSXS", "manifest.xml"), "<ExtensionManifest ExtensionBundleId='other.product' ExtensionBundleVersion='1.0.0'/>");
            bool refused = false; try { Install(destination, home, null); } catch { refused = true; }
            if (!refused || !File.ReadAllText(Path.Combine(destination, "CSXS", "manifest.xml")).Contains("other.product")) throw new Exception("Se reemplazó una carpeta ajena.");
#if ILLUSTRATOR_UNIVERSAL
            string testRegistry = @"Software\SublimRebirth-Installer-Test-" + Guid.NewGuid().ToString("N");
            try
            {
                string first = testRegistry + @"\CSXS.7", last = testRegistry + @"\CSXS.12";
                using (var key = Registry.CurrentUser.CreateSubKey(first))
                    key.SetValue("PlayerDebugMode", 0, RegistryValueKind.DWord);
                var existing = new CepSetting(first);
                var absent = new CepSetting(last);
                string registryDestination = Path.Combine(root, "registry-test-extension");
                string registryBackup = Install(registryDestination, home, testRegistry);
                if (File.ReadAllLines(Path.Combine(registryBackup, "CEP-registro.txt")).Length != 6)
                    throw new Exception("Falta el respaldo de un runtime CEP.");
                for (int major = 7; major <= 12; major++)
                    using (var key = Registry.CurrentUser.OpenSubKey(testRegistry + @"\CSXS." + major))
                        if (key == null || !Object.Equals(key.GetValue("PlayerDebugMode"), "1") ||
                            key.GetValueKind("PlayerDebugMode") != RegistryValueKind.String)
                            throw new Exception("No se configuró correctamente CEP " + major + ".");
                existing.Restore();
                absent.Restore();
                using (var key = Registry.CurrentUser.OpenSubKey(first))
                    if (!Object.Equals(key.GetValue("PlayerDebugMode"), 0) ||
                        key.GetValueKind("PlayerDebugMode") != RegistryValueKind.DWord)
                        throw new Exception("No se restauró el valor previo de CEP.");
                using (var key = Registry.CurrentUser.OpenSubKey(last))
                    if (key.GetValue("PlayerDebugMode") != null)
                        throw new Exception("No se restauró el estado sin valor de CEP.");
            }
            finally { Registry.CurrentUser.DeleteSubKeyTree(testRegistry, false); }
#endif
            File.WriteAllText(report, "OK: SHA-256 de todos los archivos, versión, instalación limpia, actualización con respaldo, rechazo de otra extensión y limpieza temporal.\r\nRegistro y extensión reales sin cambios.\r\n", Encoding.UTF8);
#if ILLUSTRATOR_2026_PILOT || ILLUSTRATOR_2023_PILOT || ILLUSTRATOR_2019_PILOT || ILLUSTRATOR_UNIVERSAL
#if ILLUSTRATOR_UNIVERSAL
            File.AppendAllText(report, "OK: configuración y restauración de CEP comprobadas en claves temporales.\r\n", Encoding.UTF8);
            string runtimeReport = "CEP " + string.Join(", ", CepVersions);
#else
            string runtimeReport = RegistryPath + @"\CSXS." + CepMajor;
#endif
            File.AppendAllText(report, "Target: " + IllustratorName + " | ILST " + HostRange + " | CSXS " + CepRuntime + " | " + runtimeReport + "\r\n", Encoding.UTF8);
#endif
        }
        finally { if (Directory.Exists(root)) Directory.Delete(root, true); }
    }

    static void InstallForUser()
    {
        string userSid;
        using (var identity = WindowsIdentity.GetCurrent()) userSid = identity.User.Value;
        using (var mutex = new Mutex(false, @"Global\SublimRebirth.Install." + userSid))
        {
            bool locked;
            try { locked = mutex.WaitOne(0); }
            catch (AbandonedMutexException) { locked = true; }
            if (!locked) throw new Exception("Ya hay otro instalador de SublimRebirth en ejecución para tu usuario. Espera a que termine.");
            try
            {
                string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                Install(Path.Combine(appData, "Adobe", "CEP", "extensions", BundleId), Path.Combine(appData, "SublimRebirth", "installer"), RegistryPath);
            }
            finally { mutex.ReleaseMutex(); }
        }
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
                    InstallForUser();
                    status.Text = "Instalación completada.\r\n\r\n1. Abre " + IllustratorName + ".\r\n2. Ve a Ventana > Extensiones > SUBLIMREBIRTH · Diseños.\r\n3. Activa tu licencia y abre tu plantilla AI.";
                    status.ForeColor = Color.FromArgb(165,222,188); close.Focus();
                }
                catch (Exception e) { status.Text = "No se pudo instalar.\r\n\r\n" + e.Message; status.ForeColor = Color.FromArgb(255,179,191); install.Enabled = true; }
            };
            Controls.AddRange(new Control[] { title, version, status, install, close });
        }
    }
}
