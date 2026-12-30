using DriveMedic.Core.Abstractions;
using DriveMedic.Core.Models;

namespace DriveMedic.Core.Safety;

/// <summary>
/// Enforces DriveMedic data protection rules:
/// - Initial diagnostics are strictly read-only.
/// - Destructive operations are never exposed as one-click actions in Simple Mode.
/// - Every write operation requires explicit physical-device identification and confirmation.
/// </summary>
public sealed class SafetyPolicyService : ISafetyGuard
{
    public bool IsOperationPermittedInMode(string operationId, OperatingMode mode, bool isDestructive)
    {
        if (string.IsNullOrWhiteSpace(operationId))
            return false;

        if (!isDestructive)
            return true;

        return mode == OperatingMode.Advanced;
    }

    public string GetSafetyWarningMessage(string operationName, StorageDeviceInfo device)
    {
        return $"WARNING: '{operationName}' may modify data on physical device {device.DevicePath} " +
               $"({device.DisplayName}, {FormatBytes(device.TotalCapacityBytes)}). " +
               "Verify the exact target drive before continuing. Back up critical data or create a disk image first.";
    }

    public static string FormatBytes(ulong bytes)
    {
        if (bytes == 0) return "0 B";
        string[] units = ["B", "KB", "MB", "GB", "TB", "PB"];
        double value = bytes;
        int unit = 0;
        while (value >= 1024 && unit < units.Length - 1)
        {
            value /= 1024;
            unit++;
        }
        return $"{value:0.##} {units[unit]}";
    }
}
