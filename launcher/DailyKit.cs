using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

static class Program
{
    static string Root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
    public sealed class Anchor : Form
    {
        public Anchor()
        {
            ShowInTaskbar = false;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            Bounds = new Rectangle(-4000, -4000, 1, 1);
            Opacity = 0;
        }
    }

    static void Log(string s)
    {
        try
        {
            File.AppendAllText(Path.Combine(Root, "data", "launcher.log"),
                DateTime.Now.ToString("HH:mm:ss") + "  " + s + "\r\n", Encoding.UTF8);
        }
        catch { }
    }
    static Process serverProc = null;
    static Process widgetProc = null;
    static NotifyIcon tray = null;
    static Mutex mutex = null;

    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    static extern IntPtr GetConsoleWindow();

    [System.Runtime.InteropServices.DllImport("user32.dll")]
    static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [STAThread]
    static void Main(string[] args)
    {
        try { ShowWindow(GetConsoleWindow(), 0); } catch { }
        bool boot = Has(args, "--boot");
        bool widgetOnly = Has(args, "--widget");
        bool expand = Has(args, "--expand");

        Log("启动 args=" + string.Join(" ", args));
        bool created = false;
        mutex = new Mutex(true, "DailyKit_SingleInstance_v1", out created);
        Log("mutex created=" + created);
        if (!created)
        {
            SignalExisting();
            return;
        }

        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        int port = EnsureServer();
        Log("port=" + port);
        if (port <= 0)
        {
            MessageBox.Show("启动失败：找不到 Python 运行环境或 app.py。\n请确认 DailyKit 目录完整。",
                "日常工坊", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }

        Log("桌面小日历已改为内嵌侧边栏，不再单独启动");

        if (!boot && !widgetOnly)
            OpenMain(port);

        BuildTray(port);
        Log("tray ready, entering loop");
        Anchor anchor = new Anchor();
        Application.Run(new ApplicationContext(anchor));
    }

    static bool Has(string[] a, string flag)
    {
        foreach (string s in a) if (s == flag) return true;
        return false;
    }

    // ------------------------------------------------------------ 服务
    static int ReadPort()
    {
        try
        {
            string p = Path.Combine(Root, "data", "server.json");
            if (!File.Exists(p)) return 0;
            string txt = File.ReadAllText(p, Encoding.UTF8);
            Match m = Regex.Match(txt, "\"port\"\\s*:\\s*(\\d+)");
            return m.Success ? int.Parse(m.Groups[1].Value) : 0;
        }
        catch { return 0; }
    }

    static bool Ping(int port)
    {
        if (port <= 0) return false;
        try
        {
            using (TcpClient c = new TcpClient())
            {
                IAsyncResult ar = c.BeginConnect("127.0.0.1", port, null, null);
                if (!ar.AsyncWaitHandle.WaitOne(700)) return false;
                c.EndConnect(ar);
                return true;
            }
        }
        catch { return false; }
    }

    static int EnsureServer()
    {
        int port = ReadPort();
        if (Ping(port)) return port;

        string py = Path.Combine(Root, @"runtime\python\pythonw.exe");
        if (!File.Exists(py)) py = "pythonw.exe";
        string script = Path.Combine(Root, "app.py");
        if (!File.Exists(script)) return 0;

        try
        {
            ProcessStartInfo psi = new ProcessStartInfo(py, "\"" + script + "\" --no-open");
            psi.WorkingDirectory = Root;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            serverProc = Process.Start(psi);
        }
        catch { return 0; }

        for (int i = 0; i < 60; i++)
        {
            Thread.Sleep(400);
            port = ReadPort();
            if (Ping(port)) return port;
        }
        return ReadPort();
    }

    static void StartWidget(bool expand)
    {
        try
        {
            string py = Path.Combine(Root, @"runtime\python\pythonw.exe");
            if (!File.Exists(py)) py = "pythonw.exe";
            string script = Path.Combine(Root, "widget.py");
            if (!File.Exists(script)) return;
            ProcessStartInfo psi = new ProcessStartInfo(py, "\"" + script + "\"" + (expand ? " --expand" : ""));
            psi.WorkingDirectory = Root;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            widgetProc = Process.Start(psi);
            Log("widget started pid=" + (widgetProc == null ? 0 : widgetProc.Id));
        }
        catch (Exception e) { Log("widget failed: " + e.Message); }
    }

    static void OpenMain(int port)
    {
        try
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/open-main");
            req.Method = "POST";
            req.ContentType = "application/json";
            byte[] body = Encoding.UTF8.GetBytes("{}");
            req.ContentLength = body.Length;
            using (Stream s = req.GetRequestStream()) s.Write(body, 0, body.Length);
            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse()) { }
        }
        catch
        {
            try { Process.Start("http://127.0.0.1:" + port + "/"); } catch { }
        }
    }

    static void SignalExisting()
    {
        int port = ReadPort();
        if (!Ping(port))
        {
            Log("已有实例但服务未响应，尝试重新拉起服务");
            port = EnsureServer();
        }
        if (port > 0) OpenMain(port);
        else Log("服务无法启动");
    }

    // ------------------------------------------------------------ 托盘
    static Icon MakeIcon()
    {
        Bitmap bmp = new Bitmap(32, 32);
        using (Graphics g = Graphics.FromImage(bmp))
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.Clear(Color.Transparent);
            using (LinearGradientBrush b = new LinearGradientBrush(new Rectangle(0, 0, 32, 32),
                Color.FromArgb(124, 140, 255), Color.FromArgb(176, 107, 255), 55f))
            {
                g.FillEllipse(b, 1, 1, 30, 30);
            }
            using (Font f = new Font("Microsoft YaHei UI", 15, FontStyle.Bold, GraphicsUnit.Pixel))
            using (StringFormat sf = new StringFormat())
            {
                sf.Alignment = StringAlignment.Center;
                sf.LineAlignment = StringAlignment.Center;
                g.DrawString("日", f, Brushes.White, new RectangleF(0, 1, 32, 31), sf);
            }
        }
        IntPtr h = bmp.GetHicon();
        return Icon.FromHandle(h);
    }

    static void BuildTray(int port)
    {
        tray = new NotifyIcon();
        tray.Icon = MakeIcon();
        tray.Text = "日常工坊 DailyKit";
        tray.Visible = true;

        ContextMenuStrip menu = new ContextMenuStrip();
        menu.Items.Add("打开主界面", null, delegate { OpenMain(port); });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("退出", null, delegate
        {
            if (tray != null) { tray.Visible = false; tray.Dispose(); }
            try { if (widgetProc != null && !widgetProc.HasExited) widgetProc.Kill(); } catch { }
            try { if (serverProc != null && !serverProc.HasExited) serverProc.Kill(); } catch { }
            Environment.Exit(0);
        });
        tray.ContextMenuStrip = menu;
        tray.DoubleClick += delegate { OpenMain(port); };
    }
}
