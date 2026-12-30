using System.Windows;
using System.Windows.Interop;
using DriveMedic.App.ViewModels;
using DriveMedic.Infrastructure.Services;

namespace DriveMedic.App;

public partial class MainWindow : Window
{
    private readonly DeviceWatcherService _watcher;

    public MainWindow(MainViewModel viewModel, DeviceWatcherService watcher)
    {
        InitializeComponent();
        DataContext = viewModel;
        _watcher = watcher;

        SourceInitialized += OnSourceInitialized;
        Closed += (_, _) => _watcher.Stop();
    }

    private void OnSourceInitialized(object? sender, EventArgs e)
    {
        if (PresentationSource.FromVisual(this) is HwndSource source)
        {
            source.AddHook(WndProc);
            _watcher.Start();
        }
    }

    private IntPtr WndProc(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        _watcher.ProcessWindowMessage(msg, wParam, lParam);
        return IntPtr.Zero;
    }
}
