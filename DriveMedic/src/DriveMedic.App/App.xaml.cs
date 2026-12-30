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

        DispatcherUnhandledException += OnDispatcherUnhandledException;
        AppDomain.CurrentDomain.UnhandledException += OnUnhandledDomainException;

        try
        {
            var dataRoot = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "DriveMedic");
            Directory.CreateDirectory(dataRoot);

            _logger = new StructuredFileLogger(Path.Combine(dataRoot, "logs"));

            var settings = new JsonSettingsService(Path.Combine(dataRoot, "settings.json"));
            await settings.LoadAsync();

            var repository = new SqliteHistoryRepository(Path.Combine(dataRoot, "drivemedic.db"));
            await repository.InitializeAsync();

            var storage = new NativeStorageService();
            var watcher = new DeviceWatcherService();
            var safety = new SafetyPolicyService();

            var viewModel = new MainViewModel(storage, watcher, repository, settings, safety, _logger, dataRoot);
            var window = new MainWindow(viewModel, watcher);
            MainWindow = window;
            window.Show();

            await viewModel.RefreshDevicesAsync();
        }
        catch (Exception ex)
        {
            try
            {
                if (_logger is not null)
                    await _logger.LogAsync("Critical", "Startup", "DriveMedic failed to start", ex);
            }
            catch
            {
                // Logging failure must not mask the startup error dialog
            }

            MessageBox.Show(
                $"DriveMedic encountered an error during startup:\n\n{ex.Message}",
                "DriveMedic Startup Error",
                MessageBoxButton.OK,
                MessageBoxImage.Error);
            Shutdown(1);
        }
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
            try
            {
                _logger?.LogAsync("Critical", "AppDomain", "Unhandled fatal exception", ex).GetAwaiter().GetResult();
            }
            catch
            {
                // Best-effort logging on fatal exit
            }
        }
    }
}
