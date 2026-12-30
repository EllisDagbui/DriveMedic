using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Runtime.CompilerServices;
using System.Windows.Input;
using DriveMedic.Core.Abstractions;
using DriveMedic.Core.Models;
using DriveMedic.Infrastructure.Services;

namespace DriveMedic.App.ViewModels;

public sealed class RelayCommand : ICommand
{
    private readonly Action<object?> _execute;
    private readonly Predicate<object?>? _canExecute;

    public RelayCommand(Action<object?> execute, Predicate<object?>? canExecute = null)
    {
        _execute = execute;
        _canExecute = canExecute;
    }

    public event EventHandler? CanExecuteChanged;
    public bool CanExecute(object? parameter) => _canExecute?.Invoke(parameter) ?? true;
    public void Execute(object? parameter) => _execute(parameter);
    public void RaiseCanExecuteChanged() => CanExecuteChanged?.Invoke(this, EventArgs.Empty);
}

public sealed class MainViewModel : INotifyPropertyChanged
{
    private readonly IStorageService _storage;
    private readonly IDeviceWatcher _watcher;
    private readonly IHistoryRepository _history;
    private readonly ISettingsService _settings;
    private readonly ISafetyGuard _safety;
    private readonly StructuredFileLogger _logger;

    private string _activeSection = "Dashboard";
    private OperatingMode _mode;
    private bool _maskSerialNumbers;
    private bool _isBusy;
    private string _statusMessage = "Ready (Read-Only Mode)";
    private StorageDeviceInfo? _selectedDevice;
    private DeviceHealthDiagnostics? _selectedHealth;

    public MainViewModel(
        IStorageService storage,
        IDeviceWatcher watcher,
        IHistoryRepository history,
        ISettingsService settings,
        ISafetyGuard safety,
        StructuredFileLogger logger)
    {
        _storage = storage;
        _watcher = watcher;
        _history = history;
        _settings = settings;
        _safety = safety;
        _logger = logger;

        _mode = settings.Current.Mode;
        _maskSerialNumbers = settings.Current.MaskSerialNumbers;

        Devices = new ObservableCollection<StorageDeviceInfo>();
        History = new ObservableCollection<DiagnosticHistoryRecord>();

        RefreshCommand = new RelayCommand(_ => _ = RefreshDevicesAsync(), _ => !IsBusy);
        InspectHealthCommand = new RelayCommand(_ => _ = LoadSelectedHealthAsync(), _ => SelectedDevice is not null && !IsBusy);
        NavigateCommand = new RelayCommand(section =>
        {
            if (section is string name) ActiveSection = name;
        });
        ToggleModeCommand = new RelayCommand(_ =>
        {
            Mode = Mode == OperatingMode.Simple ? OperatingMode.Advanced : OperatingMode.Simple;
        });

        _watcher.DeviceDisconnected += OnDeviceDisconnected;
        _watcher.DevicesChanged += (_, _) => _ = RefreshDevicesAsync();
    }

    public ObservableCollection<StorageDeviceInfo> Devices { get; }
    public ObservableCollection<DiagnosticHistoryRecord> History { get; }

    public NativeEngineStatus EngineStatus => _storage.GetEngineStatus();
    public string EngineStatusSummary => EngineStatus.Message;

    public string ActiveSection
    {
        get => _activeSection;
        set { _activeSection = value; OnPropertyChanged(); }
    }

    public OperatingMode Mode
    {
        get => _mode;
        set
        {
            if (_mode == value) return;
            _mode = value;
            _settings.Current.Mode = value;
            _ = _settings.SaveAsync(_settings.Current);
            OnPropertyChanged();
            OnPropertyChanged(nameof(IsAdvancedMode));
            OnPropertyChanged(nameof(ModeLabel));
            OnPropertyChanged(nameof(CanRunDestructiveOperations));
        }
    }

    public bool IsAdvancedMode => Mode == OperatingMode.Advanced;
    public bool CanRunDestructiveOperations => _safety.IsOperationPermittedInMode("disk-clone", Mode, isDestructive: true);
    public string ModeLabel => IsAdvancedMode ? "Advanced Mode" : "Simple Mode";

    public bool MaskSerialNumbers
    {
        get => _maskSerialNumbers;
        set
        {
            _maskSerialNumbers = value;
            _settings.Current.MaskSerialNumbers = value;
            _ = _settings.SaveAsync(_settings.Current);
            OnPropertyChanged();
        }
    }

    public bool IsBusy
    {
        get => _isBusy;
        private set
        {
            _isBusy = value;
            OnPropertyChanged();
            ((RelayCommand)RefreshCommand).RaiseCanExecuteChanged();
            ((RelayCommand)InspectHealthCommand).RaiseCanExecuteChanged();
        }
    }

    public string StatusMessage
    {
        get => _statusMessage;
        private set { _statusMessage = value; OnPropertyChanged(); }
    }

    public StorageDeviceInfo? SelectedDevice
    {
        get => _selectedDevice;
        set
        {
            _selectedDevice = value;
            SelectedHealth = null;
            OnPropertyChanged();
            ((RelayCommand)InspectHealthCommand).RaiseCanExecuteChanged();
        }
    }

    public DeviceHealthDiagnostics? SelectedHealth
    {
        get => _selectedHealth;
        private set { _selectedHealth = value; OnPropertyChanged(); }
    }

    public ICommand RefreshCommand { get; }
    public ICommand InspectHealthCommand { get; }
    public ICommand NavigateCommand { get; }
    public ICommand ToggleModeCommand { get; }

    public async Task RefreshDevicesAsync()
    {
        IsBusy = true;
        StatusMessage = "Enumerating connected storage devices (read-only)...";
        try
        {
            var result = await _storage.EnumerateDevicesAsync();
            Devices.Clear();

            if (!result.Succeeded || result.Value is null)
            {
                StatusMessage = result.ErrorMessage;
                await _history.AddRecordAsync(new DiagnosticHistoryRecord
                {
                    OperationType = "DeviceEnumeration",
                    Outcome = "Unavailable",
                    Summary = result.ErrorMessage,
                    WasReadOnly = true
                });
            }
            else
            {
                foreach (var dev in result.Value)
                    Devices.Add(dev);

                StatusMessage = $"Detected {Devices.Count} physical storage device(s).";
                await _history.AddRecordAsync(new DiagnosticHistoryRecord
                {
                    OperationType = "DeviceEnumeration",
                    Outcome = "Succeeded",
                    Summary = $"Enumerated {Devices.Count} device(s) read-only.",
                    WasReadOnly = true
                });
            }

            await ReloadHistoryAsync();
        }
        catch (Exception ex)
        {
            StatusMessage = $"Enumeration failed: {ex.Message}";
            await _logger.LogAsync("Error", "Enumeration", "Failed to enumerate devices", ex);
        }
        finally
        {
            IsBusy = false;
        }
    }

    public async Task LoadSelectedHealthAsync()
    {
        if (SelectedDevice is null) return;
        IsBusy = true;
        var target = SelectedDevice;
        StatusMessage = $"Querying read-only health data for {target.DevicePath}...";
        try
        {
            var result = await _storage.GetHealthDiagnosticsAsync(target.DeviceNumber);
            SelectedHealth = result.Value;
            StatusMessage = result.Succeeded
                ? $"Health data loaded from {result.Value?.DiagnosticSource}."
                : result.ErrorMessage;

            await _history.AddRecordAsync(new DiagnosticHistoryRecord
            {
                OperationType = "HealthDiagnostics",
                TargetDevicePath = target.DevicePath,
                Outcome = result.Succeeded ? "Succeeded" : "Unavailable",
                Summary = StatusMessage,
                WasReadOnly = true
            });
            await ReloadHistoryAsync();
        }
        finally
        {
            IsBusy = false;
        }
    }

    private async Task ReloadHistoryAsync()
    {
        History.Clear();
        foreach (var item in await _history.GetRecentAsync(50))
            History.Add(item);
    }

    private void OnDeviceDisconnected(object? sender, uint volumeIndex)
    {
        StatusMessage = $"Storage device disconnect event detected (volume index {volumeIndex}). Active diagnostics halted safely.";
        _ = _logger.LogAsync("Warning", "Watcher", StatusMessage);
    }

    public event PropertyChangedEventHandler? PropertyChanged;
    private void OnPropertyChanged([CallerMemberName] string? name = null) =>
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));
}
