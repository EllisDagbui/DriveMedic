using System.Runtime.InteropServices;
using System.Text;
using DriveMedic.Core.Abstractions;
using DriveMedic.Core.Models;
using DriveMedic.Infrastructure.Native;

namespace DriveMedic.Infrastructure.Services;

public sealed class NativeStorageService : IStorageService
{
    private readonly NativeEngineStatus _status;

    public NativeStorageService()
    {
        _status = ProbeNativeEngine();
    }

    public NativeEngineStatus GetEngineStatus() => _status;

    private static NativeEngineStatus ProbeNativeEngine()
    {
        try
        {
            var code = NativeStorageInterop.dm_get_abi_info(out var abi);
            if (code != 0)
                return new NativeEngineStatus(false, OperatingSystem.IsWindows(), 0, 0,
                    $"Native engine returned status {code}.");

            var expectedDevSize = (uint)Marshal.SizeOf<DmDeviceInfo>();
            var expectedHealthSize = (uint)Marshal.SizeOf<DmHealthInfo>();
            var expectedPartSize = (uint)Marshal.SizeOf<DmPartitionInfo>();
            var actualPartSize = NativeStorageInterop.dm_get_partition_struct_size();
            if (abi.AbiMajor != NativeConstants.ExpectedAbiMajor ||
                abi.DeviceInfoStructSize != expectedDevSize ||
                abi.HealthInfoStructSize != expectedHealthSize ||
                actualPartSize != expectedPartSize)
            {
                return new NativeEngineStatus(
                    false,
                    abi.PlatformIsWindows == 1,
                    abi.AbiMajor,
                    abi.AbiMinor,
                    $"ABI mismatch detected (DLL major={abi.AbiMajor}, dev={abi.DeviceInfoStructSize}/{expectedDevSize}, health={abi.HealthInfoStructSize}/{expectedHealthSize}, part={actualPartSize}/{expectedPartSize}).");
            }

            return new NativeEngineStatus(
                true,
                abi.PlatformIsWindows == 1,
                abi.AbiMajor,
                abi.AbiMinor,
                $"DriveMedic.Native ABI v{abi.AbiMajor}.{abi.AbiMinor} verified.");
        }
        catch (DllNotFoundException ex)
        {
            return new NativeEngineStatus(false, OperatingSystem.IsWindows(), 0, 0,
                $"Native DLL not found: {ex.Message}");
        }
        catch (BadImageFormatException ex)
        {
            return new NativeEngineStatus(false, OperatingSystem.IsWindows(), 0, 0,
                $"Native DLL architecture mismatch (requires x64): {ex.Message}");
        }
        catch (EntryPointNotFoundException ex)
        {
            return new NativeEngineStatus(false, OperatingSystem.IsWindows(), 0, 0,
                $"Native DLL export mismatch: {ex.Message}");
        }
        catch (Exception ex)
        {
            return new NativeEngineStatus(false, OperatingSystem.IsWindows(), 0, 0,
                $"Native engine initialization error: {ex.Message}");
        }
    }

    public Task<StorageOperationResult<IReadOnlyList<StorageDeviceInfo>>> EnumerateDevicesAsync(CancellationToken ct = default)
    {
        return Task.Run(() =>
        {
            ct.ThrowIfCancellationRequested();
            if (!_status.IsAvailable)
                return StorageOperationResult<IReadOnlyList<StorageDeviceInfo>>.Fail(-8, _status.Message);

            var buffer = new DmDeviceInfo[NativeConstants.MaxDevices];
            var status = NativeStorageInterop.dm_enumerate_devices(buffer, (uint)buffer.Length, out var count);
            if (status != 0)
                return StorageOperationResult<IReadOnlyList<StorageDeviceInfo>>.Fail(status, ReadLastError(status));

            var list = new List<StorageDeviceInfo>((int)count);
            for (var i = 0; i < count; i++)
                list.Add(MapDevice(buffer[i]));

            return StorageOperationResult<IReadOnlyList<StorageDeviceInfo>>.Ok(list);
        }, ct);
    }

    public Task<StorageOperationResult<StorageDeviceInfo>> GetDeviceDetailsAsync(uint deviceNumber, CancellationToken ct = default)
    {
        return Task.Run(() =>
        {
            ct.ThrowIfCancellationRequested();
            if (!_status.IsAvailable)
                return StorageOperationResult<StorageDeviceInfo>.Fail(-8, _status.Message);

            var raw = new DmDeviceInfo { StructSize = (uint)Marshal.SizeOf<DmDeviceInfo>() };
            var status = NativeStorageInterop.dm_get_device_details(deviceNumber, ref raw);
            return status == 0
                ? StorageOperationResult<StorageDeviceInfo>.Ok(MapDevice(raw))
                : StorageOperationResult<StorageDeviceInfo>.Fail(status, ReadLastError(status));
        }, ct);
    }

    public Task<StorageOperationResult<DeviceHealthDiagnostics>> GetHealthDiagnosticsAsync(uint deviceNumber, CancellationToken ct = default)
    {
        return Task.Run(() =>
        {
            ct.ThrowIfCancellationRequested();
            if (!_status.IsAvailable)
                return StorageOperationResult<DeviceHealthDiagnostics>.Fail(-8, _status.Message);

            var raw = new DmHealthInfo { StructSize = (uint)Marshal.SizeOf<DmHealthInfo>() };
            var status = NativeStorageInterop.dm_get_health_diagnostics(deviceNumber, ref raw);
            var health = MapHealth(raw);

            return status == 0
                ? StorageOperationResult<DeviceHealthDiagnostics>.Ok(health)
                : StorageOperationResult<DeviceHealthDiagnostics>.Fail(status, ReadLastError(status));
        }, ct);
    }

    public Task<StorageOperationResult<DiskLayoutInfo>> GetDiskLayoutAsync(uint deviceNumber, ulong totalCapacityBytes, CancellationToken ct = default)
    {
        return Task.Run(() =>
        {
            ct.ThrowIfCancellationRequested();
            if (!_status.IsAvailable)
                return StorageOperationResult<DiskLayoutInfo>.Fail(-8, _status.Message);

            var buffer = new DmPartitionInfo[128];
            var status = NativeStorageInterop.dm_get_disk_layout(deviceNumber, buffer, (uint)buffer.Length, out var count, out var styleCode);
            if (status != 0)
                return StorageOperationResult<DiskLayoutInfo>.Fail(status, ReadLastError(status));

            var style = Enum.IsDefined(typeof(PartitionStyleKind), (int)styleCode)
                ? (PartitionStyleKind)styleCode
                : PartitionStyleKind.Raw;

            var parts = new List<DiskPartitionInfo>((int)count);
            for (var i = 0; i < count; i++)
            {
                var raw = buffer[i];
                var label = raw.PartitionStyle == 1
                    ? (!string.IsNullOrWhiteSpace(raw.GptName) ? raw.GptName : DriveMedic.Core.Services.PartitionTableParser.DescribeGptTypeGuid(raw.GptTypeGuid))
                    : DriveMedic.Core.Services.PartitionTableParser.DescribeMbrType((byte)raw.MbrPartitionType);

                parts.Add(new DiskPartitionInfo
                {
                    PartitionNumber = raw.PartitionNumber,
                    Style = style,
                    MbrType = (byte)raw.MbrPartitionType,
                    IsBootable = raw.IsBootable == 1,
                    IsRecognized = raw.IsRecognized == 1,
                    StartingOffsetBytes = raw.StartingOffsetBytes,
                    LengthBytes = raw.LengthBytes,
                    GptTypeGuid = raw.GptTypeGuid ?? string.Empty,
                    Label = label,
                    FileSystem = raw.PartitionStyle == 0 ? DriveMedic.Core.Services.PartitionTableParser.DescribeMbrType((byte)raw.MbrPartitionType) : "Unknown"
                });
            }

            var withGaps = DriveMedic.Core.Services.PartitionTableParser.FillUnallocatedGaps(parts, totalCapacityBytes);
            return StorageOperationResult<DiskLayoutInfo>.Ok(new DiskLayoutInfo
            {
                DeviceNumber = deviceNumber,
                Style = style,
                TotalCapacityBytes = totalCapacityBytes,
                Partitions = withGaps
            });
        }, ct);
    }

    public Task<StorageOperationResult<byte[]>> ReadSectorsReadOnlyAsync(uint deviceNumber, ulong byteOffset, uint byteCount, CancellationToken ct = default)
    {
        return Task.Run(() =>
        {
            ct.ThrowIfCancellationRequested();
            if (!_status.IsAvailable)
                return StorageOperationResult<byte[]>.Fail(-8, _status.Message);

            var buffer = new byte[byteCount];
            var status = NativeStorageInterop.dm_read_sectors_readonly(deviceNumber, byteOffset, byteCount, buffer, out var read);
            if (status != 0)
                return StorageOperationResult<byte[]>.Fail(status, ReadLastError(status));

            if (read < byteCount)
                Array.Resize(ref buffer, (int)read);

            return StorageOperationResult<byte[]>.Ok(buffer);
        }, ct);
    }

    private static string ReadLastError(int status)
    {
        var bytes = new byte[NativeConstants.MaxErrorChars];
        NativeStorageInterop.dm_get_last_error_message(bytes, (uint)bytes.Length);
        var len = Array.IndexOf(bytes, (byte)0);
        if (len < 0) len = bytes.Length;
        var text = Encoding.UTF8.GetString(bytes, 0, len).Trim();
        if (!string.IsNullOrEmpty(text)) return text;

        var ptr = NativeStorageInterop.dm_status_to_string(status);
        return ptr == IntPtr.Zero ? $"Native error {status}" : (Marshal.PtrToStringAnsi(ptr) ?? $"Native error {status}");
    }

    private static StorageDeviceInfo MapDevice(DmDeviceInfo d) => new()
    {
        DeviceNumber = d.DeviceNumber,
        DevicePath = d.DevicePath ?? $"\\\\.\\PhysicalDrive{d.DeviceNumber}",
        Vendor = d.Vendor ?? string.Empty,
        Model = d.Model ?? string.Empty,
        SerialNumber = d.SerialNumber ?? string.Empty,
        FirmwareRevision = d.FirmwareRevision ?? string.Empty,
        TotalCapacityBytes = d.TotalCapacityBytes,
        LogicalSectorSize = d.LogicalSectorSize,
        PhysicalSectorSize = d.PhysicalSectorSize,
        BusType = Enum.IsDefined(typeof(StorageBusType), d.BusType) ? (StorageBusType)d.BusType : StorageBusType.Unknown,
        MediaType = Enum.IsDefined(typeof(MediaTypeHint), (int)d.IsSsdHint) ? (MediaTypeHint)d.IsSsdHint : MediaTypeHint.Unknown,
        IsRemovable = d.IsRemovable == 1,
        IsUsbBridge = d.IsUsbBridge == 1,
        ReadOnlyHandleAccessible = d.SupportsReadOnly == 1,
        LastWin32Error = d.Win32LastError
    };

    private static DeviceHealthDiagnostics MapHealth(DmHealthInfo h)
    {
        var mask = h.AvailableFieldsMask;
        return new DeviceHealthDiagnostics
        {
            DeviceNumber = h.DeviceNumber,
            SmartSupported = h.SmartSupported == 1,
            UsbBridgeBlockedPassthrough = h.IsUsbBridgeBlocked == 1,
            DiagnosticSource = string.IsNullOrWhiteSpace(h.DiagnosticSource) ? "Unavailable" : h.DiagnosticSource,
            TemperatureCelsius = (mask & NativeConstants.HealthHasTemperature) != 0 ? h.TemperatureCelsius : null,
            PowerOnHours = (mask & NativeConstants.HealthHasPowerOnHours) != 0 ? h.PowerOnHours : null,
            PowerCycleCount = (mask & NativeConstants.HealthHasPowerCycles) != 0 ? h.PowerCycleCount : null,
            PercentageUsed = (mask & NativeConstants.HealthHasPercentageUsed) != 0 ? h.PercentageUsed : null,
            AvailableSparePercent = (mask & NativeConstants.HealthHasAvailableSpare) != 0 ? h.AvailableSparePct : null,
            SpareThresholdPercent = (mask & NativeConstants.HealthHasSpareThreshold) != 0 ? h.SpareThresholdPct : null,
            MediaIntegrityErrors = (mask & NativeConstants.HealthHasMediaErrors) != 0 ? h.MediaIntegrityErrors : null,
            CriticalWarningFlags = (mask & NativeConstants.HealthHasCriticalWarning) != 0 ? h.CriticalWarningFlags : null,
            HostReads512KUnits = (mask & NativeConstants.HealthHasHostReadUnits) != 0 ? h.HostReads512KUnits : null,
            HostWrites512KUnits = (mask & NativeConstants.HealthHasHostWriteUnits) != 0 ? h.HostWrites512KUnits : null,
            SmartPredictFailure = (mask & NativeConstants.HealthHasSmartPrediction) != 0 ? (h.SmartPredictFailure == 1) : null,
            LastWin32Error = h.Win32LastError
        };
    }
}
