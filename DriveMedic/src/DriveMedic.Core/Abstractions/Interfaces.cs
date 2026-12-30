using DriveMedic.Core.Models;

namespace DriveMedic.Core.Abstractions;

public sealed record NativeEngineStatus(
    bool IsAvailable,
    bool IsWindowsPlatform,
    uint AbiMajor,
    uint AbiMinor,
    string Message);

public sealed record StorageOperationResult<T>(
    bool Succeeded,
    T? Value,
    int NativeStatusCode,
    string ErrorMessage)
{
    public static StorageOperationResult<T> Ok(T value) => new(true, value, 0, string.Empty);
    public static StorageOperationResult<T> Fail(int code, string error) => new(false, default, code, error);
}

public interface IStorageService
{
    NativeEngineStatus GetEngineStatus();
    Task<StorageOperationResult<IReadOnlyList<StorageDeviceInfo>>> EnumerateDevicesAsync(CancellationToken ct = default);
    Task<StorageOperationResult<StorageDeviceInfo>> GetDeviceDetailsAsync(uint deviceNumber, CancellationToken ct = default);
    Task<StorageOperationResult<DeviceHealthDiagnostics>> GetHealthDiagnosticsAsync(uint deviceNumber, CancellationToken ct = default);
    Task<StorageOperationResult<DiskLayoutInfo>> GetDiskLayoutAsync(uint deviceNumber, ulong totalCapacityBytes, CancellationToken ct = default);
    Task<StorageOperationResult<byte[]>> ReadSectorsReadOnlyAsync(uint deviceNumber, ulong byteOffset, uint byteCount, CancellationToken ct = default);
}

public interface IDeviceWatcher
{
    event EventHandler<uint>? DeviceDisconnected;
    event EventHandler? DevicesChanged;
    void Start();
    void Stop();
}

public interface IHistoryRepository
{
    Task InitializeAsync(CancellationToken ct = default);
    Task AddRecordAsync(DiagnosticHistoryRecord record, CancellationToken ct = default);
    Task<IReadOnlyList<DiagnosticHistoryRecord>> GetRecentAsync(int limit = 100, CancellationToken ct = default);
}

public interface ISettingsService
{
    AppSettings Current { get; }
    Task LoadAsync(CancellationToken ct = default);
    Task SaveAsync(AppSettings settings, CancellationToken ct = default);
}

public interface ISafetyGuard
{
    bool IsOperationPermittedInMode(string operationId, OperatingMode mode, bool isDestructive);
    string GetSafetyWarningMessage(string operationName, StorageDeviceInfo device);
}
