using System.IO;
using System.Windows;
using System.Windows.Threading;
using DriveMedic.Core.Safety;
using DriveMedic.Data;
using DriveMedic.Infrastructure.Services;
using DriveMedic.App.ViewModels;

namespace DriveMedic.App;

public partial class App : Application
{
    private StructuredFileLogger? _logger;

    protected override async void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);

        var dataRoot = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "DriveMedic");

        _logger = new StructuredFileLogger(Path.Combine(dataRoot, "logs"));

        DispatcherUnhandledException += OnDispatcherUnhandledException;
        AppDomain.CurrentDomain.UnhandledException += OnUnhandledDomainException;

        var settings = new JsonSettingsService(Path.Combine(dataRoot, "settings.json"));
        await settings.LoadAsync();

        var repository = new SqliteHistoryRepository(Path.Combine(dataRoot, "drivemedic.db"));
        await repository.InitializeAsync();

        var storage = new NativeStorageService();
        var watcher = new DeviceWatcherService();
        var safety = new SafetyPolicyService();

        var viewModel = new MainViewModel(storage, watcher, repository, settings, safety, _logger);
        var window = new MainWindow(viewModel, watcher);
        MainWindow = window;
        window.Show();

        await viewModel.RefreshDevicesAsync();
    }

    private void OnDispatcherUnhandledException(object sender, DispatcherUnhandledExceptionEventArgs e)
    {
        _ = _logger?.LogAsync("Error", "UI", "Unhandled WPF dispatcher exception", e.Exception);
        MessageBox.Show(
            $"An unexpected error occurred and was logged safely:\n\n{e.Exception.Message}",
            "DriveMedic Error",
            MessageBoxButton.OK,
            MessageBoxImage.Error);
        e.Handled = true;
    }

    private void OnUnhandledDomainException(object sender, UnhandledExceptionEventArgs e)
    {
        if (e.ExceptionObject is Exception ex)
        {
            _logger?.LogAsync("Critical", "AppDomain", "Unhandled fatal exception", ex).GetAwaiter().GetResult();
        }
    }
}
