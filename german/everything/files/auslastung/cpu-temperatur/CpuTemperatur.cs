// Liest die Temperatur des Prozessors über AMDs "Ryzen Master Monitoring SDK" und gibt sie an die Taste "Auslastung" weiter.
// Läuft mit Adminrechten als geplante Aufgabe, weil AMD das verlangt. Deshalb so wenig wie möglich:
// Es nimmt keine Befehle an, liest nur einen Wert und misst nur, solange die Taste verbunden ist (Seite 2 zu sehen).
// Protokoll: je Messung eine Zeile, "54.3" oder "fehler <Grund>".
// Aufruf: ohne Argumente = Dauerbetrieb. "--einmal <Datei>" = einmal messen und Ergebnis in die Datei schreiben.
//         "--test <Pipe>" = erfundene Werte auf einer eigenen Pipe, ohne AMD und ohne Adminrechte.
using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;

static class CpuTemperatur
{
    const string PIPE = "streamdeck-cpu-temperatur";
    const int TAKT_MS = 2000;
    const int LEITUNGEN = 4; // damit schnelles Umschalten der Seite nie auf eine alte Verbindung warten muss

    // ---- AMDs Bibliothek ----
    // Aufrufe über die Funktionstabellen der C++-Klassen, Reihenfolge aus IPlatform.h, IDeviceManager.h, IDevice.h und ICPUEx.h.

    [DllImport("kernel32", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr LoadLibraryEx(string datei, IntPtr leer, uint art);
    [DllImport("kernel32", SetLastError = true, CharSet = CharSet.Ansi)] static extern IntPtr GetProcAddress(IntPtr bibliothek, string name);

    [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate IntPtr Holen();
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate IntPtr HolenVon(IntPtr selbst);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate byte PlattformStart(IntPtr selbst, IntPtr hersteller, byte nurCpu);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate IntPtr GeraetHolen(IntPtr selbst, int art, uint nummer);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int ArtHolen(IntPtr selbst);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int WerteHolen(IntPtr selbst, IntPtr werte);

    // Mehrfach vorhandene Namen legt Microsofts Compiler in umgekehrter Reihenfolge ab: GetDevice(Art, Nummer) ist deshalb Platz 3, nicht 2.
    const int PLATTFORM_START = 0, PLATTFORM_GERAETE = 2, GERAETE_HOLEN = 3, GERAET_ART = 7, CPU_WERTE = 17;
    const int CPU = 0;
    const int TEMPERATUR = 72; // Stelle von dTemperature in CPUParameters
    const int PLATZ = 4096;    // CPUParameters hat 192 Byte, der Rest ist Reserve

    static T Funktion<T>(IntPtr objekt, int platz) where T : class
    {
        IntPtr tabelle = Marshal.ReadIntPtr(objekt);
        return (T)(object)Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(tabelle, platz * IntPtr.Size), typeof(T));
    }

    static IntPtr prozessor = IntPtr.Zero;
    static IntPtr werte;
    static WerteHolen werteHolen;

    static void Starten()
    {
        string ordner = Environment.GetEnvironmentVariable("AMDRMMONITORSDKPATH", EnvironmentVariableTarget.Machine);
        if (string.IsNullOrEmpty(ordner)) throw new Exception("AMD-Paket nicht installiert");
        string datei = Path.Combine(ordner, "bin\\Platform.dll");
        // Nur Dateien aus AMDs Ordner und aus System32 laden (0x100 | 0x800).
        IntPtr bibliothek = LoadLibraryEx(datei, IntPtr.Zero, 0x900);
        if (bibliothek == IntPtr.Zero) throw new Exception("Platform.dll nicht geladen, Windows-Fehler " + Marshal.GetLastWin32Error());
        IntPtr einstieg = GetProcAddress(bibliothek, "GetPlatform");
        if (einstieg == IntPtr.Zero) throw new Exception("GetPlatform fehlt");
        IntPtr plattform = ((Holen)Marshal.GetDelegateForFunctionPointer(einstieg, typeof(Holen)))();
        if (Funktion<PlattformStart>(plattform, PLATTFORM_START)(plattform, IntPtr.Zero, 0) == 0) throw new Exception("AMD-Paket startet nicht (Adminrechte oder Treiber fehlen)");
        IntPtr geraete = Funktion<HolenVon>(plattform, PLATTFORM_GERAETE)(plattform);
        IntPtr geraet = Funktion<GeraetHolen>(geraete, GERAETE_HOLEN)(geraete, CPU, 0);
        if (geraet == IntPtr.Zero) throw new Exception("Prozessor nicht gefunden");
        if (Funktion<ArtHolen>(geraet, GERAET_ART)(geraet) != CPU) throw new Exception("Gerät ist kein Prozessor");
        werteHolen = Funktion<WerteHolen>(geraet, CPU_WERTE);
        werte = Marshal.AllocHGlobal(PLATZ);
        for (int i = 0; i < PLATZ; i += 8) Marshal.WriteInt64(werte, i, 0);
        prozessor = geraet;
    }

    // ---- Messen: höchstens einmal je Sekunde, egal wie viele Tasten verbunden sind ----

    static readonly object schloss = new object();
    static readonly Stopwatch uhr = Stopwatch.StartNew();
    static bool erfunden;
    static string letzte;
    static long ab = 0;

    static string Messen()
    {
        lock (schloss)
        {
            if (letzte != null && uhr.ElapsedMilliseconds < ab) return letzte;
            int pause = 1000;
            try
            {
                if (erfunden) letzte = (50 + uhr.ElapsedMilliseconds / 1000 % 10 + 0.5).ToString("0.0", CultureInfo.InvariantCulture);
                else
                {
                    if (prozessor == IntPtr.Zero) { pause = 30000; Starten(); pause = 1000; }
                    int status = werteHolen(prozessor, werte);
                    double grad = BitConverter.Int64BitsToDouble(Marshal.ReadInt64(werte, TEMPERATUR));
                    if (status != 0) throw new Exception("AMD meldet Status " + status);
                    if (!(grad > 0 && grad < 130)) throw new Exception("unglaubwürdiger Wert " + grad.ToString(CultureInfo.InvariantCulture));
                    letzte = grad.ToString("0.0", CultureInfo.InvariantCulture);
                }
            }
            catch (Exception e) { letzte = "fehler " + e.Message.Replace("\r", " ").Replace("\n", " "); }
            ab = uhr.ElapsedMilliseconds + pause;
            return letzte;
        }
    }

    // ---- Weitergeben ----

    static void Leitung(string name)
    {
        // Nur der angemeldete Benutzer und Admins dürfen sich verbinden. Eigene Leitungen dieses Namens dürfen nur Admins anlegen.
        var rechte = new PipeSecurity();
        rechte.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User, erfunden ? PipeAccessRights.FullControl : PipeAccessRights.ReadWrite, AccessControlType.Allow));
        rechte.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null), PipeAccessRights.FullControl, AccessControlType.Allow));
        for (;;)
        {
            try
            {
                using (var pipe = new NamedPipeServerStream(name, PipeDirection.InOut, LEITUNGEN, PipeTransmissionMode.Byte, PipeOptions.None, 0, 0, rechte))
                {
                    pipe.WaitForConnection();
                    for (;;)
                    {
                        byte[] zeile = Encoding.UTF8.GetBytes(Messen() + "\n");
                        pipe.Write(zeile, 0, zeile.Length); // bricht ab, sobald die Taste weg ist
                        Thread.Sleep(TAKT_MS);
                    }
                }
            }
            catch (IOException) { Thread.Sleep(50); }
            catch (UnauthorizedAccessException) { Thread.Sleep(5000); }
        }
    }

    static int Main(string[] a)
    {
        if (a.Length == 2 && a[0] == "--einmal")
        {
            string erste = Messen();
            Thread.Sleep(1100);
            File.WriteAllText(a[1], erste + "\r\n" + Messen() + "\r\n");
            return 0;
        }
        string name = PIPE;
        if (a.Length == 2 && a[0] == "--test") { erfunden = true; name = a[1]; }
        else if (a.Length != 0) return 2;

        bool neu;
        using (new Mutex(true, "Local\\" + name, out neu))
        {
            if (!neu) return 0; // läuft schon
            for (int i = 1; i < LEITUNGEN; i++) new Thread(() => Leitung(name)) { IsBackground = true }.Start();
            Leitung(name);
        }
        return 0;
    }
}
