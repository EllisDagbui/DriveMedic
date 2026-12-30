using System.Runtime.InteropServices;

namespace DriveMedic.Infrastructure.Native;

internal static class NativeConstants
{
    public const string DllName = "DriveMedic.Native.dll";
    public const uint ExpectedAbiMajor = 1;
    public const uint ExpectedAbiMinor = 0;
    public const int MaxPathChars = 260;
    public const int MaxTextChars = 128;
    public const int MaxErrorChars = 512;
    public const int MaxDevices = 64;

    public const uint HealthHasTemperature      = 1u << 0;
    public const uint HealthHasPowerOnHours     = 1u << 1;
    public const uint HealthHasPowerCycles      = 1u << 2;
    public const uint HealthHasPercentageUsed   = 1u << 3;
    public const uint HealthHasAvailableSpare   = 1u << 4;
    public const uint HealthHasSpareThreshold   = 1u << 5;
    public const uint HealthHasMediaErrors      = 1u << 6;
    public const uint HealthHasCriticalWarning  = 1u << 7;
    public const uint HealthHasHostReadUnits    = 1u << 8;
    public const uint HealthHasHostWriteUnits   = 1u << 9;
    public const uint HealthHasSmartPrediction  = 1u << 10;
}

[StructLayout(LayoutKind.Sequential, Pack = 8)]
internal struct DmAbiInfo
{
    public uint StructSize;
    public uint AbiMajor;
    public uint AbiMinor;
    public uint PlatformIsWindows;
    public uint DeviceInfoStructSize;
    public uint HealthInfoStructSize;
}

[StructLayout(LayoutKind.Sequential, Pack = 8, CharSet = CharSet.Ansi)]
internal struct DmDeviceInfo
{
    public uint StructSize;
    public uint DeviceNumber;
    public ulong TotalCapacityBytes;
    public uint LogicalSectorSize;
    public uint PhysicalSectorSize;
    public int BusType;
    public uint IsRemovable;
    public uint IsSsdHint;
    public uint IsUsbBridge;
    public uint SupportsReadOnly;
    public uint Win32LastError;

    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = NativeConstants.MaxPathChars)]
    public string DevicePath;

    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = NativeConstants.MaxTextChars)]
    public string Vendor;

    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = NativeConstants.MaxTextChars)]
    public string Model;

    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = NativeConstants.MaxTextChars)]
    public string SerialNumber;

    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = NativeConstants.MaxTextChars)]
    public string FirmwareRevision;
}

[StructLayout(LayoutKind.Sequential, Pack = 8, CharSet = CharSet.Ansi)]
internal struct DmHealthInfo
{
    public uint StructSize;
    public uint DeviceNumber;
    public uint AvailableFieldsMask;
    public uint SmartSupported;
    public uint IsUsbBridgeBlocked;
    public int TemperatureCelsius;
    public ulong PowerOnHours;
    public ulong PowerCycleCount;
    public uint PercentageUsed;
    public uint AvailableSparePct;
    public uint SpareThresholdPct;
    public ulong MediaIntegrityErrors;
    public uint CriticalWarningFlags;
    public ulong HostReads512KUnits;
    public ulong HostWrites512KUnits;
    public uint SmartPredictFailure;
    public uint Win32LastError;

    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = NativeConstants.MaxTextChars)]
    public string DiagnosticSource;
}

[StructLayout(LayoutKind.Sequential, Pack = 8, CharSet = CharSet.Ansi)]
internal struct DmPartitionInfo
{
    public uint StructSize;
    public uint PartitionNumber;
    public uint PartitionStyle;
    public uint MbrPartitionType;
    public uint IsBootable;
    public uint IsRecognized;
    public ulong StartingOffsetBytes;
    public ulong LengthBytes;

    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 40)]
    public string GptTypeGuid;

    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 72)]
    public string GptName;
}

internal static class NativeStorageInterop
{
    [DllImport(NativeConstants.DllName, CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
    public static extern int dm_get_abi_info(out DmAbiInfo outInfo);

    [DllImport(NativeConstants.DllName, CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
    public static extern uint dm_get_partition_struct_size();

    [DllImport(NativeConstants.DllName, CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
    public static extern int dm_enumerate_devices(
        [Out] DmDeviceInfo[] outDevices,
        uint capacity,
        out uint outCount);

    [DllImport(NativeConstants.DllName, CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
    public static extern int dm_get_device_details(uint deviceNumber, ref DmDeviceInfo outInfo);

    [DllImport(NativeConstants.DllName, CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
    public static extern int dm_get_health_diagnostics(uint deviceNumber, ref DmHealthInfo outHealth);

    [DllImport(NativeConstants.DllName, CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
    public static extern int dm_get_disk_layout(
        uint deviceNumber,
        [Out] DmPartitionInfo[] outPartitions,
        uint capacity,
        out uint outCount,
        out uint outPartitionStyle);

    [DllImport(NativeConstants.DllName, CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
    public static extern int dm_read_sectors_readonly(
        uint deviceNumber,
        ulong byteOffset,
        uint byteCount,
        [Out] byte[] outBuffer,
        out uint outBytesRead);

    [DllImport(NativeConstants.DllName, CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
    public static extern int dm_get_last_error_message(
        [Out, MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 1)] byte[] outBuffer,
        uint bufferSize);

    [DllImport(NativeConstants.DllName, CallingConvention = CallingConvention.Cdecl, ExactSpelling = true)]
    public static extern IntPtr dm_status_to_string(int status);
}
