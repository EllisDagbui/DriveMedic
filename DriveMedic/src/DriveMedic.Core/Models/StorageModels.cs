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
}
