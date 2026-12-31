using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.CompilerServices;
using System.Security.Principal;
using System.Text.Json;
using System.Windows;
using System.Windows.Input;
using DriveMedic.Core.Abstractions;
using DriveMedic.Core.Models;
using DriveMedic.Core.Safety;
using DriveMedic.Core.Services;
using DriveMedic.Infrastructure.Services;
using Microsoft.Win32;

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

public sealed record DeviceRowItem(
    StorageDeviceInfo Source,
    bool MaskSerial,
    string HealthLabel = "Unchecked")
{
    public uint DeviceNumber => Source.DeviceNumber;
    public string DevicePath => Source.DevicePath;
    public string DisplayName => Source.DisplayName;
    public string Vendor => string.IsNullOrWhiteSpace(Source.Vendor) ? "Unavailable" : Source.Vendor;
    public string Model => string.IsNullOrWhiteSpace(Source.Model) ? "Unavailable" : Source.Model;
    public string BusTypeText => Source.BusType.ToString();
    public string MediaTypeText => Source.MediaType.ToString();
    public string CapacityFormatted => Source.TotalCapacityBytes > 0
        ? SafetyPolicyService.FormatBytes(Source.TotalCapacityBytes)
        : "Unavailable";
    public string FirmwareDisplay => string.IsNullOrWhiteSpace(Source.FirmwareRevision) ? "Unavailable" : Source.FirmwareRevision;
    public string SerialDisplay => Source.GetSerialDisplay(MaskSerial);
    public string SectorSizesDisplay => Source.LogicalSectorSize > 0
        ? $"{Source.LogicalSectorSize} B logical / {(Source.PhysicalSectorSize > 0 ? Source.PhysicalSectorSize : Source.LogicalSectorSize)} B physical"
        : "Unavailable";
    public string RemovableDisplay => Source.IsRemovable ? "Yes" : "No";
    public string UsbBridgeDisplay => Source.IsUsbBridge ? "Yes (SMART may be limited)" : "No";
    public string ReadOnlyAccessDisplay => Source.ReadOnlyHandleAccessible ? "Accessible" : "Requires Administrator";
    public string Win32ErrorDisplay => Source.LastWin32Error == 0 ? "0 (None)" : Source.LastWin32Error.ToString();
    public string HealthDisplay => HealthLabel;
}

public sealed record PartitionRowItem(
    string Label,
    string FileSystem,
    string SizeText,
    string OffsetText,
    string StyleText,
    string StatusText,
    double WidthRatio,
    string FillHex,
    bool IsUnallocated);

public sealed record HealthAttributeRow(
    string Name,
    string SourceProtocol,
    string Value);

public sealed record SurfaceCellItem(string ColorHex, string Tooltip);

public sealed class MainViewModel : INotifyPropertyChanged
{
    private readonly IStorageService _storage;
    private readonly IDeviceWatcher _watcher;
    private readonly IHistoryRepository _history;
    private readonly ISettingsService _settings;
    private readonly ISafetyGuard _safety;
    private readonly StructuredFileLogger _logger;
    private readonly string _dataRoot;

    private readonly BenchmarkService _benchmark = new();
    private readonly CapacityIntegrityService _capacity = new();
    private readonly FileSystemService _fileSystem = new();
    private readonly DataRecoveryService _recovery;
    private readonly SurfaceScanService _surface;
    private readonly DiskImagingService _imaging;

    private CancellationTokenSource? _activeCts;
    private int _layoutLoadVersion;
    private bool _suppressSelectionReset;
    private string _activeSection = "Dashboard";
    private string _activeViewKind = "Dashboard";
    private OperatingMode _mode;
    private bool _maskSerialNumbers;
    private bool _confirmBeforeAnyWrite;
    private bool _recommendImagingBeforeRepair;
    private string _minimumLogLevel;
    private int _temperatureWarningCelsius;
    private bool _isBusy;
    private double _operationProgress;
    private string _statusMessage = "Ready (Read-Only Mode)";
    private string _healthNotice = "Select a connected drive and run a read-only health diagnostic.";
    private string _healthOverallLabel = "Unchecked";
    private string _healthSimpleSummary = "Run a health check to view plain-language diagnostics.";
    private string _partitionSummary = "Select a device to inspect its MBR/GPT partition layout.";
    private string _benchmarkSummary = "Choose a mounted volume and test size to run a safe temporary-file benchmark.";
    private string _benchmarkSeqRead = "—";
    private string _benchmarkSeqWrite = "—";
    private string _benchmarkRandRead = "—";
    private string _benchmarkRandWrite = "—";
    private string _benchmarkLatency = "—";
    private string _benchmarkTargetDir = string.Empty;
    private bool _benchmarkRunWrite = true;
    private bool _benchmarkSustained;
    private string _capacitySummary = "Writes uniquely keyed blocks to a temporary file, reads back, and verifies every byte.";
    private string _capacityTargetDir = string.Empty;
    private int _testSizeMb = 64;
    private string _fsLogOutput = string.Empty;
    private string _selectedVolumeRoot = string.Empty;
    private string _recoveryStatus = "Strictly read-only signature scan. Save recovered files only to a different physical drive.";
    private string _recoveryFilter = "All";
    private string _surfaceSummary = "Read-only sector timing map: Readable / Slow / Unreadable / Not Tested.";
    private string _imagingStatus = "Creates a verified read-only raw image (.img) with SHA-256 checksum and unreadable-sector log.";
    private string _cloneWarning = "Disk cloning requires Advanced Mode, explicit source/destination confirmation, and a destination at least as large as the source.";
    private DeviceRowItem? _selectedDevice;
    private DeviceHealthDiagnostics? _selectedHealth;
    private RecoverableFileEntry? _selectedRecoverable;

    public MainViewModel(
        IStorageService storage,
        IDeviceWatcher watcher,
        IHistoryRepository history,
        ISettingsService settings,
        ISafetyGuard safety,
        StructuredFileLogger logger,
        string dataRoot = "")
    {
        _storage = storage;
        _watcher = watcher;
        _history = history;
        _settings = settings;
        _safety = safety;
        _logger = logger;
        _dataRoot = string.IsNullOrWhiteSpace(dataRoot)
            ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DriveMedic")
            : dataRoot;

        _recovery = new DataRecoveryService(storage);
        _surface = new SurfaceScanService(storage);
        _imaging = new DiskImagingService(storage);

        _mode = settings.Current.Mode;
        _maskSerialNumbers = settings.Current.MaskSerialNumbers;
        _confirmBeforeAnyWrite = settings.Current.ConfirmBeforeAnyWrite;
        _recommendImagingBeforeRepair = settings.Current.RecommendImagingBeforeRepair;
        _minimumLogLevel = string.IsNullOrWhiteSpace(settings.Current.MinimumLogLevel) ? "Information" : settings.Current.MinimumLogLevel;
        _temperatureWarningCelsius = settings.Current.TemperatureWarningCelsius is >= 35 and <= 90
            ? settings.Current.TemperatureWarningCelsius
            : 60;

        IsAdministrator = CheckIsAdministrator();

        Devices = new ObservableCollection<DeviceRowItem>();
        Partitions = new ObservableCollection<PartitionRowItem>();
        HealthRows = new ObservableCollection<HealthAttributeRow>();
        HealthFindings = new ObservableCollection<HealthFinding>();
        Volumes = new ObservableCollection<FileSystemDiagnosticReport>();
        RecoverableFiles = new ObservableCollection<RecoverableFileEntry>();
        SurfaceCells = new ObservableCollection<SurfaceCellItem>();
        History = new ObservableCollection<DiagnosticHistoryRecord>();

        LogLevels = ["Information", "Warning", "Error"];
        TestSizeOptionsMb = [16, 64, 128, 256];
        RecoveryFilters = ["All", ".jpg", ".png", ".pdf", ".zip", ".mp4", ".gif", ".bmp"];

        var defaultDir = Path.GetTempPath();
        _benchmarkTargetDir = defaultDir;
        _capacityTargetDir = defaultDir;

        RefreshCommand = new RelayCommand(_ => _ = RefreshDevicesAsync(), _ => !IsBusy);
        InspectHealthCommand = new RelayCommand(_ => _ = LoadSelectedHealthAsync(), _ => SelectedDevice is not null && !IsBusy);
        LoadLayoutCommand = new RelayCommand(_ => _ = LoadSelectedLayoutAsync(), _ => SelectedDevice is not null && !IsBusy);
        RunBenchmarkCommand = new RelayCommand(_ => _ = RunBenchmarkAsync(), _ => !IsBusy);
        RunCapacityVerifyCommand = new RelayCommand(_ => _ = RunCapacityVerifyAsync(), _ => !IsBusy);
        RefreshVolumesCommand = new RelayCommand(_ => RefreshVolumes());
        RunChkdskReadOnlyCommand = new RelayCommand(_ => _ = RunChkdskAsync(false), _ => !IsBusy && !string.IsNullOrWhiteSpace(SelectedVolumeRoot));
        RunChkdskRepairCommand = new RelayCommand(_ => _ = RunChkdskAsync(true), _ => !IsBusy && !string.IsNullOrWhiteSpace(SelectedVolumeRoot));
        ScanRecoveryCommand = new RelayCommand(_ => _ = RunRecoveryScanAsync(), _ => SelectedDevice is not null && !IsBusy);
        RecoverSelectedCommand = new RelayCommand(_ => _ = RecoverSelectedFileAsync(), _ => SelectedDevice is not null && SelectedRecoverable is not null && !IsBusy);
        RunSurfaceScanCommand = new RelayCommand(_ => _ = RunSurfaceScanAsync(), _ => SelectedDevice is not null && !IsBusy);
        CreateImageCommand = new RelayCommand(_ => _ = CreateDiskImageAsync(), _ => SelectedDevice is not null && !IsBusy);
        CancelOperationCommand = new RelayCommand(_ => _activeCts?.Cancel(), _ => IsBusy);
        NavigateCommand = new RelayCommand(section =>
        {
            if (section is string name) NavigateTo(name);
        });
        ToggleModeCommand = new RelayCommand(_ =>
        {
            Mode = Mode == OperatingMode.Simple ? OperatingMode.Advanced : OperatingMode.Simple;
        });
        SaveSettingsCommand = new RelayCommand(_ => _ = PersistSettingsAsync(showNotice: true));
        ExportReportJsonCommand = new RelayCommand(_ => ExportReport("json"));
        ExportReportCsvCommand = new RelayCommand(_ => ExportReport("csv"));
        ExportReportTxtCommand = new RelayCommand(_ => ExportReport("txt"));
        ExportReportPdfCommand = new RelayCommand(_ => ExportReport("pdf"));
        ReloadHistoryCommand = new RelayCommand(_ => _ = ReloadHistoryAsync());
        RestartAsAdminCommand = new RelayCommand(_ => RestartAsAdministrator());
        OpenDataFolderCommand = new RelayCommand(_ => OpenDataFolder());

        _watcher.DeviceDisconnected += OnDeviceDisconnected;
        _watcher.DevicesChanged += (_, _) => _ = RefreshDevicesAsync();

        PopulateHealthRows(null);
        RefreshVolumes();
    }

    public ObservableCollection<DeviceRowItem> Devices { get; }
    public ObservableCollection<PartitionRowItem> Partitions { get; }
    public ObservableCollection<HealthAttributeRow> HealthRows { get; }
    public ObservableCollection<HealthFinding> HealthFindings { get; }
    public ObservableCollection<FileSystemDiagnosticReport> Volumes { get; }
    public ObservableCollection<RecoverableFileEntry> RecoverableFiles { get; }
    public ObservableCollection<SurfaceCellItem> SurfaceCells { get; }
    public ObservableCollection<DiagnosticHistoryRecord> History { get; }
    public IReadOnlyList<string> LogLevels { get; }
    public IReadOnlyList<int> TestSizeOptionsMb { get; }
    public IReadOnlyList<string> RecoveryFilters { get; }

    public NativeEngineStatus EngineStatus => _storage.GetEngineStatus();
    public string EngineStatusSummary => EngineStatus.Message;
    public bool IsAdministrator { get; }
    public bool NeedsElevation => !IsAdministrator;
    public string PrivilegeLabel => IsAdministrator ? "Administrator" : "Standard User";
    public string DataFolderPath => _dataRoot;

    public string ActiveSection { get => _activeSection; private set { _activeSection = value; OnPropertyChanged(); } }
    public string ActiveViewKind { get => _activeViewKind; private set { _activeViewKind = value; OnPropertyChanged(); } }

    public OperatingMode Mode
    {
        get => _mode;
        set
        {
            if (_mode == value) return;
            _mode = value;
            _ = PersistSettingsAsync(showNotice: false);
            OnPropertyChanged();
            OnPropertyChanged(nameof(IsAdvancedMode));
            OnPropertyChanged(nameof(ModeLabel));
            OnPropertyChanged(nameof(ModeDescription));
            OnPropertyChanged(nameof(CanRunDestructiveOperations));
        }
    }

    public bool IsAdvancedMode => Mode == OperatingMode.Advanced;
    public bool CanRunDestructiveOperations => _safety.IsOperationPermittedInMode("disk-clone", Mode, isDestructive: true);
    public string ModeLabel => IsAdvancedMode ? "Advanced Mode" : "Simple Mode";
    public string ModeDescription => IsAdvancedMode
        ? "Technician view: exposes raw SMART values, Win32 codes, sector geometry, and advanced tools."
        : "Guided view: clear explanations, safe read-only workflows, and destructive actions locked out.";

    public bool MaskSerialNumbers
    {
        get => _maskSerialNumbers;
        set
        {
            if (_maskSerialNumbers == value) return;
            _maskSerialNumbers = value;
            RebuildDeviceRows();
            _ = PersistSettingsAsync(showNotice: false);
            OnPropertyChanged();
        }
    }

    public bool ConfirmBeforeAnyWrite { get => _confirmBeforeAnyWrite; set { _confirmBeforeAnyWrite = value; OnPropertyChanged(); } }
    public bool RecommendImagingBeforeRepair { get => _recommendImagingBeforeRepair; set { _recommendImagingBeforeRepair = value; OnPropertyChanged(); } }
    public string MinimumLogLevel { get => _minimumLogLevel; set { _minimumLogLevel = value; OnPropertyChanged(); } }
    public int TemperatureWarningCelsius { get => _temperatureWarningCelsius; set { _temperatureWarningCelsius = Math.Clamp(value, 35, 90); OnPropertyChanged(); } }

    public bool IsBusy
    {
        get => _isBusy;
        private set
        {
            _isBusy = value;
            OnPropertyChanged();
            RaiseCommandStates();
        }
    }

    public double OperationProgress { get => _operationProgress; private set { _operationProgress = value; OnPropertyChanged(); } }
    public string StatusMessage { get => _statusMessage; private set { _statusMessage = value; OnPropertyChanged(); } }
    public string HealthNotice { get => _healthNotice; private set { _healthNotice = value; OnPropertyChanged(); } }
    public string HealthOverallLabel { get => _healthOverallLabel; private set { _healthOverallLabel = value; OnPropertyChanged(); } }
    public string HealthSimpleSummary { get => _healthSimpleSummary; private set { _healthSimpleSummary = value; OnPropertyChanged(); } }
    public string PartitionSummary { get => _partitionSummary; private set { _partitionSummary = value; OnPropertyChanged(); } }
    public string BenchmarkSummary { get => _benchmarkSummary; private set { _benchmarkSummary = value; OnPropertyChanged(); } }
    public string BenchmarkSeqRead { get => _benchmarkSeqRead; private set { _benchmarkSeqRead = value; OnPropertyChanged(); } }
    public string BenchmarkSeqWrite { get => _benchmarkSeqWrite; private set { _benchmarkSeqWrite = value; OnPropertyChanged(); } }
    public string BenchmarkRandRead { get => _benchmarkRandRead; private set { _benchmarkRandRead = value; OnPropertyChanged(); } }
    public string BenchmarkRandWrite { get => _benchmarkRandWrite; private set { _benchmarkRandWrite = value; OnPropertyChanged(); } }
    public string BenchmarkLatency { get => _benchmarkLatency; private set { _benchmarkLatency = value; OnPropertyChanged(); } }
    public string BenchmarkTargetDir { get => _benchmarkTargetDir; set { _benchmarkTargetDir = value; OnPropertyChanged(); } }
    public bool BenchmarkRunWrite { get => _benchmarkRunWrite; set { _benchmarkRunWrite = value; OnPropertyChanged(); } }
    public bool BenchmarkSustained { get => _benchmarkSustained; set { _benchmarkSustained = value; OnPropertyChanged(); } }
    public string CapacitySummary { get => _capacitySummary; private set { _capacitySummary = value; OnPropertyChanged(); } }
    public string CapacityTargetDir { get => _capacityTargetDir; set { _capacityTargetDir = value; OnPropertyChanged(); } }
    public int TestSizeMb { get => _testSizeMb; set { _testSizeMb = value; OnPropertyChanged(); } }
    public string FsLogOutput { get => _fsLogOutput; private set { _fsLogOutput = value; OnPropertyChanged(); } }
    public string SelectedVolumeRoot { get => _selectedVolumeRoot; set { _selectedVolumeRoot = value ?? string.Empty; OnPropertyChanged(); RaiseCommandStates(); } }
    public string RecoveryStatus { get => _recoveryStatus; private set { _recoveryStatus = value; OnPropertyChanged(); } }
    public string RecoveryFilter { get => _recoveryFilter; set { _recoveryFilter = value; OnPropertyChanged(); } }
    public string SurfaceSummary { get => _surfaceSummary; private set { _surfaceSummary = value; OnPropertyChanged(); } }
    public string ImagingStatus { get => _imagingStatus; private set { _imagingStatus = value; OnPropertyChanged(); } }
    public string CloneWarning { get => _cloneWarning; private set { _cloneWarning = value; OnPropertyChanged(); } }

    public int DeviceCount => Devices.Count;
    public string TotalCapacitySummary => SafetyPolicyService.FormatBytes(
        Devices.Aggregate(0UL, (sum, d) => sum + d.Source.TotalCapacityBytes));
    public string TotalVolumeFreeSummary => SafetyPolicyService.FormatBytes(
        Volumes.Where(v => v.IsReady).Aggregate(0UL, (sum, v) => sum + v.FreeBytes));
    public int AttentionCount => Devices.Count(d => d.HealthLabel is "Caution" or "Critical");
    public bool HasDevices => Devices.Count > 0;
    public bool HasNoDevices => Devices.Count == 0;
    public bool HasSelectedDevice => SelectedDevice is not null;

    public DeviceRowItem? SelectedDevice
    {
        get => _selectedDevice;
        set
        {
            if (_suppressSelectionReset)
            {
                _selectedDevice = value;
                OnPropertyChanged();
                OnPropertyChanged(nameof(HasSelectedDevice));
                return;
            }
            _selectedDevice = value;
            SelectedHealth = null;
            HealthOverallLabel = value?.HealthLabel ?? "Unchecked";
            HealthFindings.Clear();
            PopulateHealthRows(null);
            HealthNotice = value is null
                ? "Select a connected drive and run a read-only health diagnostic."
                : IsAdministrator
                    ? $"Ready to query read-only SMART / NVMe health for {value.DevicePath} ({value.DisplayName})."
                    : $"Reading raw SMART / NVMe health for {value.DevicePath} requires Administrator privileges.";
            OnPropertyChanged();
            OnPropertyChanged(nameof(HasSelectedDevice));
            RaiseCommandStates();
            if (value is not null) _ = LoadSelectedLayoutAsync();
        }
    }

    public DeviceHealthDiagnostics? SelectedHealth { get => _selectedHealth; private set { _selectedHealth = value; OnPropertyChanged(); } }
    public RecoverableFileEntry? SelectedRecoverable { get => _selectedRecoverable; set { _selectedRecoverable = value; OnPropertyChanged(); RaiseCommandStates(); } }

    public ICommand RefreshCommand { get; }
    public ICommand InspectHealthCommand { get; }
    public ICommand LoadLayoutCommand { get; }
    public ICommand RunBenchmarkCommand { get; }
    public ICommand RunCapacityVerifyCommand { get; }
    public ICommand RefreshVolumesCommand { get; }
    public ICommand RunChkdskReadOnlyCommand { get; }
    public ICommand RunChkdskRepairCommand { get; }
    public ICommand ScanRecoveryCommand { get; }
    public ICommand RecoverSelectedCommand { get; }
    public ICommand RunSurfaceScanCommand { get; }
    public ICommand CreateImageCommand { get; }
    public ICommand CancelOperationCommand { get; }
    public ICommand NavigateCommand { get; }
    public ICommand ToggleModeCommand { get; }
    public ICommand SaveSettingsCommand { get; }
    public ICommand ExportReportJsonCommand { get; }
    public ICommand ExportReportCsvCommand { get; }
    public ICommand ExportReportTxtCommand { get; }
    public ICommand ExportReportPdfCommand { get; }
    public ICommand ReloadHistoryCommand { get; }
    public ICommand RestartAsAdminCommand { get; }
    public ICommand OpenDataFolderCommand { get; }

    public void NavigateTo(string section)
    {
        ActiveSection = section;
        ActiveViewKind = section switch
        {
            "Dashboard" or "Devices" or "Health" or "Performance" or "Capacity" or
            "FileSystem" or "Recovery" or "Partitions" or "Surface" or "Imaging" or
            "Reports" or "Settings" => section,
            _ => "Dashboard"
        };
        if (section == "Reports") _ = ReloadHistoryAsync();
        if (section == "FileSystem") RefreshVolumes();
    }

    private void RaiseCommandStates()
    {
        ((RelayCommand)RefreshCommand).RaiseCanExecuteChanged();
        ((RelayCommand)InspectHealthCommand).RaiseCanExecuteChanged();
        ((RelayCommand)LoadLayoutCommand).RaiseCanExecuteChanged();
        ((RelayCommand)RunBenchmarkCommand).RaiseCanExecuteChanged();
        ((RelayCommand)RunCapacityVerifyCommand).RaiseCanExecuteChanged();
        ((RelayCommand)RunChkdskReadOnlyCommand).RaiseCanExecuteChanged();
        ((RelayCommand)RunChkdskRepairCommand).RaiseCanExecuteChanged();
        ((RelayCommand)ScanRecoveryCommand).RaiseCanExecuteChanged();
        ((RelayCommand)RecoverSelectedCommand).RaiseCanExecuteChanged();
        ((RelayCommand)RunSurfaceScanCommand).RaiseCanExecuteChanged();
        ((RelayCommand)CreateImageCommand).RaiseCanExecuteChanged();
        ((RelayCommand)CancelOperationCommand).RaiseCanExecuteChanged();
    }

    public async Task RefreshDevicesAsync()
    {
        IsBusy = true;
        StatusMessage = "Enumerating connected storage devices (read-only)...";
        try
        {
            RefreshVolumes();
            var result = await _storage.EnumerateDevicesAsync();
            var previousDeviceNumber = SelectedDevice?.DeviceNumber;
            Devices.Clear();

            if (!result.Succeeded || result.Value is null)
            {
                StatusMessage = string.IsNullOrWhiteSpace(result.ErrorMessage)
                    ? "Unable to enumerate storage devices."
                    : result.ErrorMessage;
                await LogHistoryAsync("DeviceEnumeration", string.Empty, "Unavailable", StatusMessage, true);
            }
            else
            {
                foreach (var dev in result.Value)
                    Devices.Add(new DeviceRowItem(dev, _maskSerialNumbers));

                StatusMessage = Devices.Count == 0
                    ? "No physical storage devices were reported by Windows."
                    : $"Detected {Devices.Count} physical storage device(s) (read-only).";

                SelectedDevice = previousDeviceNumber.HasValue
                    ? Devices.FirstOrDefault(d => d.DeviceNumber == previousDeviceNumber.Value) ?? Devices.FirstOrDefault()
                    : Devices.FirstOrDefault();

                await LogHistoryAsync("DeviceEnumeration", string.Empty, "Succeeded",
                    $"Enumerated {Devices.Count} device(s) read-only.", true);
            }

            OnPropertyChanged(nameof(DeviceCount));
            OnPropertyChanged(nameof(TotalCapacitySummary));
            OnPropertyChanged(nameof(TotalVolumeFreeSummary));
            OnPropertyChanged(nameof(AttentionCount));
            OnPropertyChanged(nameof(HasDevices));
            OnPropertyChanged(nameof(HasNoDevices));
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
            PopulateHealthRows(result.Value);

            var assessment = HealthAnalyzer.Analyze(target.Source, result.Value, _temperatureWarningCelsius);
            HealthOverallLabel = assessment.SummaryLabel;
            HealthSimpleSummary = assessment.SimpleSummary;
            HealthFindings.Clear();
            foreach (var f in assessment.Findings) HealthFindings.Add(f);

            var idx = Devices.IndexOf(target);
            if (idx >= 0)
            {
                var updated = target with { HealthLabel = assessment.SummaryLabel };
                _suppressSelectionReset = true;
                try
                {
                    Devices[idx] = updated;
                    _selectedDevice = updated;
                }
                finally
                {
                    _suppressSelectionReset = false;
                }
                OnPropertyChanged(nameof(SelectedDevice));
                OnPropertyChanged(nameof(AttentionCount));
            }

            HealthNotice = result.Succeeded && result.Value is not null
                ? $"Read-only health data retrieved from {result.Value.DiagnosticSource}."
                : result.NativeStatusCode == -3
                    ? "Access denied. Reading raw SMART / NVMe health requires Administrator privileges."
                    : string.IsNullOrWhiteSpace(result.ErrorMessage)
                        ? "Health data unavailable for this device."
                        : result.ErrorMessage;
            StatusMessage = HealthNotice;

            await LogHistoryAsync("HealthDiagnostics", target.DevicePath,
                result.Succeeded ? "Succeeded" : "Unavailable", $"{assessment.SummaryLabel}: {HealthNotice}", true);
            await ReloadHistoryAsync();
        }
        catch (Exception ex)
        {
            HealthNotice = $"Health diagnostic error: {ex.Message}";
            StatusMessage = HealthNotice;
        }
        finally
        {
            IsBusy = false;
        }
    }

    public async Task LoadSelectedLayoutAsync()
    {
        if (SelectedDevice is null) return;
        var target = SelectedDevice;
        var version = Interlocked.Increment(ref _layoutLoadVersion);
        try
        {
            var result = await _storage.GetDiskLayoutAsync(target.DeviceNumber, target.Source.TotalCapacityBytes);
            if (version != _layoutLoadVersion || SelectedDevice?.DeviceNumber != target.DeviceNumber) return;
            Partitions.Clear();
            if (!result.Succeeded || result.Value is null)
            {
                PartitionSummary = result.ErrorMessage;
                return;
            }

            var layout = result.Value;
            var total = Math.Max(1UL, layout.TotalCapacityBytes);
            foreach (var p in layout.Partitions)
            {
                var ratio = Math.Clamp((double)p.LengthBytes / total, 0.03, 1.0);
                var color = p.IsUnallocated ? "#CBD5E1" : (p.IsBootable ? "#1A6FD4" : "#3B82F6");
                Partitions.Add(new PartitionRowItem(
                    string.IsNullOrWhiteSpace(p.Label) ? $"Partition {p.PartitionNumber}" : p.Label,
                    p.FileSystem,
                    SafetyPolicyService.FormatBytes(p.LengthBytes),
                    $"0x{p.StartingOffsetBytes:X}",
                    layout.Style.ToString().ToUpperInvariant(),
                    p.IsUnallocated ? "Unallocated" : (p.IsBootable ? "Active / Boot" : "Healthy"),
                    ratio,
                    color,
                    p.IsUnallocated));
            }
            PartitionSummary = $"{layout.Style.ToString().ToUpperInvariant()} disk — {layout.Partitions.Count(p => !p.IsUnallocated)} partition(s), {SafetyPolicyService.FormatBytes(layout.TotalCapacityBytes)} total.";
        }
        catch (Exception ex)
        {
            if (version == _layoutLoadVersion)
                PartitionSummary = $"Unable to read disk layout: {ex.Message}";
        }
    }

    private void RefreshVolumes()
    {
        Volumes.Clear();
        foreach (var v in _fileSystem.InspectMountedVolumes())
            Volumes.Add(v);
        if (string.IsNullOrWhiteSpace(SelectedVolumeRoot) && Volumes.Count > 0)
            SelectedVolumeRoot = Volumes[0].VolumeRoot;
        OnPropertyChanged(nameof(TotalVolumeFreeSummary));
    }

    private async Task RunBenchmarkAsync()
    {
        if (BenchmarkRunWrite && ConfirmBeforeAnyWrite)
        {
            var ok = MessageBox.Show(
                $"DriveMedic will create a temporary {TestSizeMb} MiB test file in:\n{BenchmarkTargetDir}\n\n" +
                "Existing user files will NOT be overwritten, and the temporary file will be deleted automatically.\n\nProceed?",
                "Confirm Non-Destructive Benchmark", MessageBoxButton.YesNo, MessageBoxImage.Question);
            if (ok != MessageBoxResult.Yes) return;
        }

        IsBusy = true;
        OperationProgress = 0;
        _activeCts = new CancellationTokenSource();
        StatusMessage = "Running storage benchmark on temporary test file...";
        try
        {
            var cfg = new BenchmarkConfig
            {
                TargetDirectory = BenchmarkTargetDir,
                TestSizeBytes = (ulong)TestSizeMb * 1024UL * 1024UL,
                RunWriteTests = BenchmarkRunWrite,
                RunSustainedPass = BenchmarkSustained
            };
            var res = await _benchmark.RunBenchmarkAsync(cfg, null, _activeCts.Token);
            BenchmarkSeqRead = res.SeqReadMBps.HasValue ? $"{res.SeqReadMBps:0.##} MB/s" : "—";
            BenchmarkSeqWrite = res.SeqWriteMBps.HasValue ? $"{res.SeqWriteMBps:0.##} MB/s" : "—";
            BenchmarkRandRead = res.RandReadIops.HasValue ? $"{res.RandReadIops:0.#} IOPS" : "—";
            BenchmarkRandWrite = res.RandWriteIops.HasValue ? $"{res.RandWriteIops:0.#} IOPS" : "—";
            BenchmarkLatency = res.AvgLatencyMs.HasValue ? $"{res.AvgLatencyMs:0.##} ms" : "—";
            BenchmarkSummary = res.WasCancelled
                ? "Benchmark cancelled. Temporary test file cleaned up."
                : $"Completed ({TestSizeMb} MiB). Cleaned up: {(res.TempFileCleanedUp ? "Yes" : "No")}. {res.Notes}";
            StatusMessage = BenchmarkSummary;
            await LogHistoryAsync("Benchmark", BenchmarkTargetDir, res.WasCancelled ? "Cancelled" : "Succeeded", BenchmarkSummary, !BenchmarkRunWrite);
            await ReloadHistoryAsync();
        }
        catch (Exception ex)
        {
            BenchmarkSummary = $"Benchmark failed: {ex.Message}";
            StatusMessage = BenchmarkSummary;
        }
        finally
        {
            _activeCts?.Dispose();
            _activeCts = null;
            IsBusy = false;
        }
    }

    private async Task RunCapacityVerifyAsync()
    {
        if (ConfirmBeforeAnyWrite)
        {
            var ok = MessageBox.Show(
                $"Verify {TestSizeMb} MiB of accessible capacity using a temporary file in:\n{CapacityTargetDir}\n\n" +
                "Existing files will NOT be modified. Proceed?",
                "Confirm Capacity Verification", MessageBoxButton.YesNo, MessageBoxImage.Question);
            if (ok != MessageBoxResult.Yes) return;
        }

        IsBusy = true;
        OperationProgress = 0;
        _activeCts = new CancellationTokenSource();
        var progress = new Progress<double>(p => OperationProgress = p * 100);
        StatusMessage = "Running fake capacity & data integrity verification...";
        try
        {
            var res = await _capacity.VerifyAsync(
                CapacityTargetDir, (ulong)TestSizeMb * 1024UL * 1024UL, 1024 * 1024, progress, _activeCts.Token);
            CapacitySummary = res.SuspiciousCapacityDetected
                ? $"WARNING: {res.MismatchBlocks} mismatch block(s), {res.UnreadableBlocks} unreadable block(s). Verified {SafetyPolicyService.FormatBytes(res.VerifiedBytes)} of {SafetyPolicyService.FormatBytes(res.TestedBytes)} tested."
                : $"Verified {SafetyPolicyService.FormatBytes(res.VerifiedBytes)} cleanly (0 mismatches). Remaining capacity unverified.";
            StatusMessage = CapacitySummary;
            await LogHistoryAsync("CapacityVerify", CapacityTargetDir,
                res.SuspiciousCapacityDetected ? "Warning" : "Succeeded", CapacitySummary, false);
            await ReloadHistoryAsync();
        }
        catch (Exception ex)
        {
            CapacitySummary = $"Verification error: {ex.Message}";
        }
        finally
        {
            _activeCts?.Dispose();
            _activeCts = null;
            IsBusy = false;
        }
    }

    private async Task RunChkdskAsync(bool allowRepair)
    {
        if (allowRepair)
        {
            var ok = MessageBox.Show(
                $"Run 'chkdsk {SelectedVolumeRoot.TrimEnd('\\')} /f'?\n\n" +
                "Ensure important files are backed up first. Proceed?",
                "Confirm File System Repair", MessageBoxButton.YesNo, MessageBoxImage.Warning);
            if (ok != MessageBoxResult.Yes) return;
        }

        IsBusy = true;
        _activeCts = new CancellationTokenSource();
        StatusMessage = $"Running chkdsk on {SelectedVolumeRoot}...";
        try
        {
            var report = await _fileSystem.RunChkdskAsync(SelectedVolumeRoot, allowRepair, _activeCts.Token);
            FsLogOutput = $"{report.Summary}\n\n{report.RawOutput}";
            StatusMessage = report.Summary;
            await LogHistoryAsync("FileSystemCheck", SelectedVolumeRoot, "Succeeded", report.Summary, !allowRepair);
            await ReloadHistoryAsync();
        }
        catch (OperationCanceledException)
        {
            StatusMessage = "chkdsk operation cancelled.";
            FsLogOutput = StatusMessage;
        }
        catch (Exception ex)
        {
            StatusMessage = $"chkdsk failed: {ex.Message}";
            FsLogOutput = StatusMessage;
        }
        finally
        {
            _activeCts?.Dispose();
            _activeCts = null;
            IsBusy = false;
        }
    }

    private async Task RunRecoveryScanAsync()
    {
        if (SelectedDevice is null) return;
        IsBusy = true;
        OperationProgress = 0;
        RecoverableFiles.Clear();
        _activeCts = new CancellationTokenSource();
        var progress = new Progress<double>(p => OperationProgress = p * 100);
        try
        {
            HashSet<string>? allowed = RecoveryFilter == "All" ? null : [RecoveryFilter];
            var limit = (ulong)TestSizeMb * 1024UL * 1024UL;
            var found = await _recovery.ScanSignaturesAsync(SelectedDevice.DeviceNumber, limit, allowed, progress, _activeCts.Token);
            foreach (var entry in found) RecoverableFiles.Add(entry);
            RecoveryStatus = $"Scanned first {TestSizeMb} MiB read-only. Found {found.Count} signature match(es).";
            await LogHistoryAsync("DataRecoveryScan", SelectedDevice.DevicePath, "Succeeded", RecoveryStatus, true);
            await ReloadHistoryAsync();
        }
        catch (OperationCanceledException)
        {
            RecoveryStatus = "Recovery scan cancelled safely.";
        }
        catch (Exception ex)
        {
            RecoveryStatus = $"Recovery scan failed: {ex.Message}";
        }
        finally
        {
            _activeCts?.Dispose();
            _activeCts = null;
            IsBusy = false;
        }
    }

    private async Task RecoverSelectedFileAsync()
    {
        if (SelectedDevice is null || SelectedRecoverable is null) return;
        var dlg = new OpenFolderDialog { Title = "Select Recovery Destination (Different Physical Drive)" };
        if (dlg.ShowDialog() != true) return;

        IsBusy = true;
        _activeCts = new CancellationTokenSource();
        try
        {
            var ok = await _recovery.RecoverEntryAsync(SelectedDevice.DeviceNumber, SelectedRecoverable, dlg.FolderName, _activeCts.Token);
            RecoveryStatus = ok
                ? $"Saved {SelectedRecoverable.Id}{SelectedRecoverable.Extension} to {dlg.FolderName}."
                : "Could not read target sectors for recovery.";
            StatusMessage = RecoveryStatus;
            await LogHistoryAsync("FileRecovery", SelectedDevice.DevicePath, ok ? "Succeeded" : "Failed", RecoveryStatus, true);
            await ReloadHistoryAsync();
        }
        catch (OperationCanceledException)
        {
            RecoveryStatus = "File recovery cancelled.";
            StatusMessage = RecoveryStatus;
        }
        catch (Exception ex)
        {
            RecoveryStatus = $"Recovery blocked or failed: {ex.Message}";
            StatusMessage = RecoveryStatus;
            MessageBox.Show(ex.Message, "Recovery Error", MessageBoxButton.OK, MessageBoxImage.Warning);
        }
        finally
        {
            _activeCts?.Dispose();
            _activeCts = null;
            IsBusy = false;
        }
    }

    private async Task RunSurfaceScanAsync()
    {
        if (SelectedDevice is null) return;
        IsBusy = true;
        OperationProgress = 0;
        SurfaceCells.Clear();
        _activeCts = new CancellationTokenSource();
        var progress = new Progress<double>(p => OperationProgress = p * 100);
        try
        {
            var res = await _surface.ScanAsync(SelectedDevice.DeviceNumber, SelectedDevice.Source.TotalCapacityBytes, 128, 250.0, progress, _activeCts.Token);
            for (int i = 0; i < res.BlockMap.Count; i++)
            {
                var (color, label) = res.BlockMap[i] switch
                {
                    SurfaceBlockState.Readable => ("#16A34A", "Readable"),
                    SurfaceBlockState.Slow => ("#D97706", "Slow"),
                    SurfaceBlockState.Unreadable => ("#DC2626", "Unreadable"),
                    _ => ("#CBD5E1", "Not tested")
                };
                SurfaceCells.Add(new SurfaceCellItem(color, $"Region {i + 1}: {label}"));
            }
            SurfaceSummary = $"Readable: {res.ReadableBlocks} | Slow: {res.SlowBlocks} | Unreadable: {res.UnreadableBlocks} | Avg Latency: {res.AvgReadLatencyMs:0.##} ms";
            StatusMessage = SurfaceSummary;
            await LogHistoryAsync("SurfaceScan", SelectedDevice.DevicePath,
                res.UnreadableBlocks > 0 ? "Warning" : "Succeeded", SurfaceSummary, true);
            await ReloadHistoryAsync();
        }
        catch (OperationCanceledException)
        {
            SurfaceSummary = "Surface scan cancelled safely.";
            StatusMessage = SurfaceSummary;
        }
        catch (Exception ex)
        {
            SurfaceSummary = $"Surface scan failed: {ex.Message}";
            StatusMessage = SurfaceSummary;
        }
        finally
        {
            _activeCts?.Dispose();
            _activeCts = null;
            IsBusy = false;
        }
    }

    private async Task CreateDiskImageAsync()
    {
        if (SelectedDevice is null) return;
        var dlg = new SaveFileDialog
        {
            Title = "Save Read-Only Raw Disk Image",
            Filter = "Raw Disk Image (*.img)|*.img",
            FileName = $"PhysicalDrive{SelectedDevice.DeviceNumber}-{DateTime.UtcNow:yyyyMMdd}.img"
        };
        if (dlg.ShowDialog() != true) return;

        IsBusy = true;
        OperationProgress = 0;
        _activeCts = new CancellationTokenSource();
        var progress = new Progress<double>(p => OperationProgress = p * 100);
        try
        {
            var sampleBytes = Math.Min(SelectedDevice.Source.TotalCapacityBytes, (ulong)TestSizeMb * 1024UL * 1024UL);
            var scopeNote = sampleBytes < SelectedDevice.Source.TotalCapacityBytes
                ? $" (capped to {TestSizeMb} MiB sample)"
                : " (full disk)";
            var res = await _imaging.CreateImageAsync(SelectedDevice.DeviceNumber, sampleBytes, dlg.FileName, progress, _activeCts.Token);
            ImagingStatus = res.WasCancelled
                ? $"Imaging cancelled after {SafetyPolicyService.FormatBytes(res.BytesImaged)}{scopeNote}."
                : $"Imaged {SafetyPolicyService.FormatBytes(res.BytesImaged)}{scopeNote} | Unreadable regions: {res.UnreadableRegions} | SHA-256: {res.Sha256Hex[..Math.Min(16, res.Sha256Hex.Length)]}...";
            StatusMessage = ImagingStatus;
            await LogHistoryAsync("DiskImage", SelectedDevice.DevicePath, res.WasCancelled ? "Cancelled" : (res.Verified ? "Succeeded" : "Warning"), ImagingStatus, true);
            await ReloadHistoryAsync();
        }
        catch (OperationCanceledException)
        {
            ImagingStatus = "Disk imaging cancelled safely.";
            StatusMessage = ImagingStatus;
        }
        catch (Exception ex)
        {
            ImagingStatus = $"Disk imaging failed: {ex.Message}";
            StatusMessage = ImagingStatus;
        }
        finally
        {
            _activeCts?.Dispose();
            _activeCts = null;
            IsBusy = false;
        }
    }

    private void RebuildDeviceRows()
    {
        var selectedNum = SelectedDevice?.DeviceNumber;
        var rawDevices = Devices.Select(d => (d.Source, d.HealthLabel)).ToList();
        _suppressSelectionReset = true;
        try
        {
            Devices.Clear();
            foreach (var (d, h) in rawDevices)
                Devices.Add(new DeviceRowItem(d, _maskSerialNumbers, h));
            if (selectedNum.HasValue)
                _selectedDevice = Devices.FirstOrDefault(d => d.DeviceNumber == selectedNum.Value);
        }
        finally
        {
            _suppressSelectionReset = false;
        }
        OnPropertyChanged(nameof(SelectedDevice));
        OnPropertyChanged(nameof(HasSelectedDevice));
    }

    private void PopulateHealthRows(DeviceHealthDiagnostics? h)
    {
        HealthRows.Clear();
        string FormatOpt<T>(T? val, string suffix = "") where T : struct =>
            val.HasValue ? $"{val.Value}{suffix}" : "Unavailable";

        HealthRows.Add(new("Diagnostic Source", "Native Engine", h?.DiagnosticSource ?? "Unavailable"));
        HealthRows.Add(new("Temperature", "NVMe Log 0x02 / ATA 0xC2", FormatOpt(h?.TemperatureCelsius, " °C")));
        HealthRows.Add(new("Power-On Hours", "NVMe Log 0x02 / ATA 0x09", FormatOpt(h?.PowerOnHours, " hrs")));
        HealthRows.Add(new("Power Cycle Count", "NVMe Log 0x02 / ATA 0x0C", FormatOpt(h?.PowerCycleCount)));
        HealthRows.Add(new("Percentage Used", "NVMe Log 0x02 / ATA 0xE7", FormatOpt(h?.PercentageUsed, "%")));
        HealthRows.Add(new("Available Spare", "NVMe Log 0x02", FormatOpt(h?.AvailableSparePercent, "%")));
        HealthRows.Add(new("Spare Threshold", "NVMe Log 0x02", FormatOpt(h?.SpareThresholdPercent, "%")));
        HealthRows.Add(new("Media & Integrity Errors", "NVMe Log 0x02", FormatOpt(h?.MediaIntegrityErrors)));
        HealthRows.Add(new("Critical Warning Flags", "NVMe Log 0x02", h is { CriticalWarningFlags: { } cw } ? $"0x{cw:X2}" : "Unavailable"));
        HealthRows.Add(new("Host Reads (512K units)", "NVMe Log 0x02", FormatOpt(h?.HostReads512KUnits)));
        HealthRows.Add(new("Host Writes (512K units)", "NVMe Log 0x02", FormatOpt(h?.HostWrites512KUnits)));
        HealthRows.Add(new("SMART Predict Failure", "IOCTL_STORAGE_PREDICT_FAILURE",
            h is { SmartPredictFailure: { } pf } ? (pf ? "Failure Predicted" : "Nominal (No Failure Predicted)") : "Unavailable"));
        HealthRows.Add(new("USB Bridge Blocked", "Protocol Check",
            h is null ? "Unavailable" : (h.UsbBridgeBlockedPassthrough ? "Yes" : "No")));
    }

    private async Task LogHistoryAsync(string op, string target, string outcome, string summary, bool readOnly)
    {
        await _history.AddRecordAsync(new DiagnosticHistoryRecord
        {
            OperationType = op,
            TargetDevicePath = target,
            Outcome = outcome,
            Summary = summary,
            WasReadOnly = readOnly
        });
    }

    private async Task PersistSettingsAsync(bool showNotice)
    {
        try
        {
            _settings.Current.Mode = _mode;
            _settings.Current.MaskSerialNumbers = _maskSerialNumbers;
            _settings.Current.ConfirmBeforeAnyWrite = _confirmBeforeAnyWrite;
            _settings.Current.RecommendImagingBeforeRepair = _recommendImagingBeforeRepair;
            _settings.Current.MinimumLogLevel = _minimumLogLevel;
            _settings.Current.TemperatureWarningCelsius = _temperatureWarningCelsius;
            await _settings.SaveAsync(_settings.Current);
            if (showNotice) StatusMessage = "Settings saved.";
        }
        catch (Exception ex)
        {
            StatusMessage = $"Could not save settings: {ex.Message}";
        }
    }

    private async Task ReloadHistoryAsync()
    {
        try
        {
            var items = await _history.GetRecentAsync(100);
            History.Clear();
            foreach (var item in items) History.Add(item);
        }
        catch (Exception ex)
        {
            StatusMessage = $"Could not load history: {ex.Message}";
        }
    }

    private void ExportReport(string format)
    {
        try
        {
            var ext = format.ToLowerInvariant();
            var filter = ext switch
            {
                "csv" => "CSV File (*.csv)|*.csv",
                "txt" => "Text File (*.txt)|*.txt",
                "pdf" => "PDF Document (*.pdf)|*.pdf",
                _ => "JSON File (*.json)|*.json"
            };
            var dialog = new SaveFileDialog
            {
                Title = $"Export DriveMedic Report ({ext.ToUpperInvariant()})",
                Filter = filter,
                FileName = $"drivemedic-report-{DateTime.UtcNow:yyyyMMdd-HHmm}.{ext}"
            };
            if (dialog.ShowDialog() != true) return;

            var rawDevices = Devices.Select(d => d.Source).ToList();
            if (ext == "pdf")
            {
                var lines = ReportFormatter.BuildTextReport(Mode, EngineStatus.Message, rawDevices, History.ToList(), MaskSerialNumbers).Split('\n').Select(l => l.TrimEnd('\r')).ToList();
                File.WriteAllBytes(dialog.FileName, ReportFormatter.BuildSimplePdf("DriveMedic Diagnostic Report", lines));
            }
            else if (ext == "csv")
            {
                File.WriteAllText(dialog.FileName, ReportFormatter.BuildCsvHistory(History.ToList()));
            }
            else if (ext == "txt")
            {
                File.WriteAllText(dialog.FileName, ReportFormatter.BuildTextReport(Mode, EngineStatus.Message, rawDevices, History.ToList(), MaskSerialNumbers));
            }
            else
            {
                var payload = new
                {
                    generatedAtUtc = DateTimeOffset.UtcNow,
                    mode = Mode.ToString(),
                    engine = EngineStatus.Message,
                    devices = Devices.Select(d => new { d.DevicePath, d.DisplayName, d.BusTypeText, d.MediaTypeText, d.CapacityFormatted, d.FirmwareDisplay, serial = d.SerialDisplay, d.UsbBridgeDisplay, health = d.HealthDisplay }),
                    history = History
                };
                File.WriteAllText(dialog.FileName, JsonSerializer.Serialize(payload, new JsonSerializerOptions { WriteIndented = true }));
            }
            StatusMessage = $"Exported {ext.ToUpperInvariant()} report to {dialog.FileName}";
        }
        catch (Exception ex)
        {
            StatusMessage = $"Report export failed: {ex.Message}";
        }
    }

    private static bool CheckIsAdministrator()
    {
        try
        {
            if (!OperatingSystem.IsWindows()) return false;
            using var identity = WindowsIdentity.GetCurrent();
            return new WindowsPrincipal(identity).IsInRole(WindowsBuiltInRole.Administrator);
        }
        catch { return false; }
    }

    private void RestartAsAdministrator()
    {
        try
        {
            var exePath = Process.GetCurrentProcess().MainModule?.FileName;
            if (string.IsNullOrEmpty(exePath)) return;
            Process.Start(new ProcessStartInfo { FileName = exePath, UseShellExecute = true, Verb = "runas" });
            Application.Current?.Shutdown();
        }
        catch (Win32Exception) { StatusMessage = "Administrator elevation was cancelled by the user."; }
        catch (Exception ex) { StatusMessage = $"Could not restart as Administrator: {ex.Message}"; }
    }

    private void OpenDataFolder()
    {
        try
        {
            Directory.CreateDirectory(_dataRoot);
            Process.Start(new ProcessStartInfo { FileName = "explorer.exe", Arguments = _dataRoot, UseShellExecute = true });
        }
        catch (Exception ex) { StatusMessage = $"Could not open data folder: {ex.Message}"; }
    }

    private void OnDeviceDisconnected(object? sender, uint volumeIndex)
    {
        _activeCts?.Cancel();
        StatusMessage = $"Storage device disconnected (volume index {volumeIndex}). Active operations halted safely.";
        _ = _logger.LogAsync("Warning", "Watcher", StatusMessage);
        _ = RefreshDevicesAsync();
    }

    public event PropertyChangedEventHandler? PropertyChanged;
    private void OnPropertyChanged([CallerMemberName] string? name = null) =>
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));
}
