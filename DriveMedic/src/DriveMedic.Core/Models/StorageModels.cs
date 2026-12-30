namespace DriveMedic.Core.Models;

public enum OperatingMode
{
    Simple = 0,
    Advanced = 1
}

public enum StorageBusType
{
    Unknown = 0,
    Ata = 1,
    Sata = 2,
    Nvme = 3,
    Usb = 4,
    Sd = 5,
    Mmc = 6,
    Scsi = 7,
    Virtual = 8
}

public enum MediaTypeHint
{
    Hdd = 0,
    Ssd = 1,
    Unknown = 2
}

public enum ModuleAvailability
{
    Implemented = 0,
    Planned = 1,
    UnavailableOnPlatform = 2
}

public sealed record StorageDeviceInfo
{
    public required uint DeviceNumber { get; init; }
    public required string DevicePath { get; init; }
    public string Vendor { get; init; } = string.Empty;
    public string Model { get; init; } = string.Empty;
    public string SerialNumber { get; init; } = string.Empty;
    public string FirmwareRevision { get; init; } = string.Empty;
    public ulong TotalCapacityBytes { get; init; }
    public uint LogicalSectorSize { get; init; }
    public uint PhysicalSectorSize { get; init; }
    public StorageBusType BusType { get; init; }
    public MediaTypeHint MediaType { get; init; } = MediaTypeHint.Unknown;
    public bool IsRemovable { get; init; }
    public bool IsUsbBridge { get; init; }
    public bool ReadOnlyHandleAccessible { get; init; }
    public uint LastWin32Error { get; init; }

    public string DisplayName =>
        string.IsNullOrWhiteSpace(Model)
            ? $"PhysicalDrive{DeviceNumber}"
            : string.IsNullOrWhiteSpace(Vendor) ? Model : $"{Vendor} {Model}";

    public string GetSerialDisplay(bool maskSerial)
    {
        if (string.IsNullOrWhiteSpace(SerialNumber))
            return "Unavailable";
        if (!maskSerial || SerialNumber.Length <= 4)
            return maskSerial && SerialNumber.Length > 0 ? "****" : SerialNumber;
        return new string('*', Math.Max(4, SerialNumber.Length - 4)) + SerialNumber[^4..];
    }
}

/// <summary>
/// Nullable properties guarantee missing SMART/NVMe attributes are never fabricated.
/// </summary>
public sealed record DeviceHealthDiagnostics
{
    public required uint DeviceNumber { get; init; }
    public bool SmartSupported { get; init; }
    public bool UsbBridgeBlockedPassthrough { get; init; }
    public string DiagnosticSource { get; init; } = "Unavailable";
    public int? TemperatureCelsius { get; init; }
    public ulong? PowerOnHours { get; init; }
    public ulong? PowerCycleCount { get; init; }
    public uint? PercentageUsed { get; init; }
    public uint? AvailableSparePercent { get; init; }
    public uint? SpareThresholdPercent { get; init; }
    public ulong? MediaIntegrityErrors { get; init; }
    public uint? CriticalWarningFlags { get; init; }
    public ulong? HostReads512KUnits { get; init; }
    public ulong? HostWrites512KUnits { get; init; }
    public bool? SmartPredictFailure { get; init; }
    public uint LastWin32Error { get; init; }
    public DateTimeOffset CapturedAtUtc { get; init; } = DateTimeOffset.UtcNow;
}

public sealed record DiagnosticHistoryRecord
{
    public long Id { get; init; }
    public required string OperationType { get; init; }
    public string TargetDevicePath { get; init; } = string.Empty;
    public required string Outcome { get; init; }
    public string Summary { get; init; } = string.Empty;
    public bool WasReadOnly { get; init; } = true;
    public DateTimeOffset TimestampUtc { get; init; } = DateTimeOffset.UtcNow;
}

public sealed class AppSettings
{
    public OperatingMode Mode { get; set; } = OperatingMode.Simple;
    public bool MaskSerialNumbers { get; set; } = true;
    public bool ConfirmBeforeAnyWrite { get; set; } = true;
    public bool RecommendImagingBeforeRepair { get; set; } = true;
    public string MinimumLogLevel { get; set; } = "Information";
    public int TemperatureWarningCelsius { get; set; } = 60;
}

public enum PartitionStyleKind
{
    Mbr = 0,
    Gpt = 1,
    Raw = 2
}

public enum HealthSeverity
{
    Unknown = 0,
    Healthy = 1,
    Warning = 2,
    Critical = 3
}

public enum SurfaceBlockState
{
    NotTested = 0,
    Readable = 1,
    Slow = 2,
    Unreadable = 3
}

public sealed record DiskPartitionInfo
{
    public uint PartitionNumber { get; init; }
    public PartitionStyleKind Style { get; init; }
    public byte MbrType { get; init; }
    public bool IsBootable { get; init; }
    public bool IsRecognized { get; init; }
    public ulong StartingOffsetBytes { get; init; }
    public ulong LengthBytes { get; init; }
    public string GptTypeGuid { get; init; } = string.Empty;
    public string Label { get; init; } = string.Empty;
    public string DriveLetter { get; init; } = string.Empty;
    public string FileSystem { get; init; } = string.Empty;
    public ulong? UsedBytes { get; init; }
    public ulong? FreeBytes { get; init; }
    public bool IsUnallocated { get; init; }
}

public sealed record DiskLayoutInfo
{
    public required uint DeviceNumber { get; init; }
    public PartitionStyleKind Style { get; init; } = PartitionStyleKind.Raw;
    public ulong TotalCapacityBytes { get; init; }
    public IReadOnlyList<DiskPartitionInfo> Partitions { get; init; } = [];
    public IReadOnlyList<string> Warnings { get; init; } = [];
}

public sealed record HealthFinding(
    string Title,
    HealthSeverity Severity,
    bool IsDeviceReported,
    string SimpleExplanation,
    string TechnicalDetail,
    string RecommendedAction);

public sealed record HealthAssessment(
    HealthSeverity OverallSeverity,
    string SummaryLabel,
    string SimpleSummary,
    IReadOnlyList<HealthFinding> Findings,
    bool RequiresAttention,
    bool HasDeviceReportedWarning);

public sealed record TemperatureReading(
    uint DeviceNumber,
    DateTimeOffset CapturedAtUtc,
    int TemperatureCelsius,
    bool ExceedsThreshold);

public sealed record BenchmarkConfig
{
    public required string TargetDirectory { get; init; }
    public ulong TestSizeBytes { get; init; } = 64UL * 1024 * 1024;
    public int BlockSizeBytes { get; init; } = 1024 * 1024;
    public int RandomBlockSizeBytes { get; init; } = 4096;
    public bool RunWriteTests { get; init; } = true;
    public bool RunSustainedPass { get; init; } = false;
    public int SustainedSeconds { get; init; } = 15;
}

public sealed record BenchmarkSample(
    double ElapsedSeconds,
    double ThroughputMBps,
    double LatencyMs,
    string Phase);

public sealed record BenchmarkResult
{
    public required string TargetDirectory { get; init; }
    public DateTimeOffset CompletedAtUtc { get; init; } = DateTimeOffset.UtcNow;
    public ulong TestSizeBytes { get; init; }
    public double? SeqReadMBps { get; init; }
    public double? SeqWriteMBps { get; init; }
    public double? RandReadIops { get; init; }
    public double? RandWriteIops { get; init; }
    public double? AvgLatencyMs { get; init; }
    public double? InitialSustainedMBps { get; init; }
    public double? FinalSustainedMBps { get; init; }
    public IReadOnlyList<BenchmarkSample> Timeline { get; init; } = [];
    public bool WasCancelled { get; init; }
    public bool TempFileCleanedUp { get; init; }
    public string Notes { get; init; } = string.Empty;
}

public sealed record CapacityVerifyResult
{
    public required string TargetDirectory { get; init; }
    public ulong AdvertisedVolumeBytes { get; init; }
    public ulong TestedBytes { get; init; }
    public ulong VerifiedBytes { get; init; }
    public ulong MismatchBlocks { get; init; }
    public ulong UnreadableBlocks { get; init; }
    public bool SuspiciousCapacityDetected { get; init; }
    public bool WasCancelled { get; init; }
    public bool TempFileCleanedUp { get; init; }
    public IReadOnlyList<string> Details { get; init; } = [];
}

public sealed record FileSystemDiagnosticReport
{
    public required string VolumeRoot { get; init; }
    public string Label { get; init; } = string.Empty;
    public string FileSystem { get; init; } = "Unknown";
    public ulong TotalBytes { get; init; }
    public ulong FreeBytes { get; init; }
    public bool IsReady { get; init; }
    public bool IsReadOnly { get; init; }
    public int? NativeCheckExitCode { get; init; }
    public string Summary { get; init; } = string.Empty;
    public IReadOnlyList<string> Findings { get; init; } = [];
    public string RawOutput { get; init; } = string.Empty;
}

public sealed record RecoverableFileEntry
{
    public required string Id { get; init; }
    public required string FileType { get; init; }
    public string Extension { get; init; } = string.Empty;
    public ulong ByteOffset { get; init; }
    public ulong EstimatedSizeBytes { get; init; }
    public string Confidence { get; init; } = "Signature match";
    public string Notes { get; init; } = string.Empty;
}

public sealed record SurfaceScanResult
{
    public required uint DeviceNumber { get; init; }
    public ulong TotalBytes { get; init; }
    public ulong ScannedBytes { get; init; }
    public int TotalBlocks { get; init; }
    public int ReadableBlocks { get; init; }
    public int SlowBlocks { get; init; }
    public int UnreadableBlocks { get; init; }
    public double AvgReadLatencyMs { get; init; }
    public bool WasCancelled { get; init; }
    public IReadOnlyList<SurfaceBlockState> BlockMap { get; init; } = [];
    public IReadOnlyList<string> ErrorRanges { get; init; } = [];
}

public sealed record DiskImageResult
{
    public required uint SourceDeviceNumber { get; init; }
    public required string DestinationPath { get; init; }
    public ulong BytesImaged { get; init; }
    public ulong UnreadableRegions { get; init; }
    public string Sha256Hex { get; init; } = string.Empty;
    public bool Verified { get; init; }
    public bool WasCancelled { get; init; }
    public IReadOnlyList<string> ReadErrors { get; init; } = [];
}

public sealed record DiskCloneResult
{
    public required uint SourceDeviceNumber { get; init; }
    public required uint DestinationDeviceNumber { get; init; }
    public ulong BytesCopied { get; init; }
    public ulong ReadErrors { get; init; }
    public bool WasCancelled { get; init; }
    public string StatusMessage { get; init; } = string.Empty;
}
