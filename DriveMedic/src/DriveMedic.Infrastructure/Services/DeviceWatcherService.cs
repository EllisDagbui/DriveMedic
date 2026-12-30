using System.Runtime.InteropServices;
using DriveMedic.Core.Abstractions;

namespace DriveMedic.Infrastructure.Services;

/// <summary>
/// Watches for storage device arrivals/removals via Windows WM_DEVICECHANGE messages
/// supplied by the host WPF window hook, preventing wasteful polling.
/// </summary>
public sealed class DeviceWatcherService : IDeviceWatcher
{
    public const int WmDeviceChange = 0x0219;
    private const int DbtDeviceArrival = 0x8000;
    private const int DbtDeviceRemoveComplete = 0x8004;
    private const int DbtDevTypVolume = 0x00000002;

    private bool _running;

    public event EventHandler<uint>? DeviceDisconnected;
    public event EventHandler? DevicesChanged;

    public void Start() => _running = true;
    public void Stop() => _running = false;

    public void ProcessWindowMessage(int msg, IntPtr wParam, IntPtr lParam)
    {
        if (!_running || msg != WmDeviceChange)
            return;

        var eventType = unchecked((int)wParam.ToInt64());
        if (eventType == DbtDeviceArrival)
        {
            DevicesChanged?.Invoke(this, EventArgs.Empty);
        }
        else if (eventType == DbtDeviceRemoveComplete)
        {
            if (lParam != IntPtr.Zero)
            {
                var hdr = Marshal.PtrToStructure<DevBroadcastHdr>(lParam);
                if (hdr.DeviceType == DbtDevTypVolume)
                {
                    var vol = Marshal.PtrToStructure<DevBroadcastVolume>(lParam);
                    var bitIndex = FirstSetBit(vol.UnitMask);
                    if (bitIndex >= 0)
                        DeviceDisconnected?.Invoke(this, (uint)bitIndex);
                }
            }
            DevicesChanged?.Invoke(this, EventArgs.Empty);
        }
    }

    private static int FirstSetBit(uint mask)
    {
        for (var i = 0; i < 32; i++)
        {
            if ((mask & (1u << i)) != 0)
                return i;
        }
        return -1;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct DevBroadcastHdr
    {
        public int Size;
        public int DeviceType;
        public int Reserved;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct DevBroadcastVolume
    {
        public int Size;
        public int DeviceType;
        public int Reserved;
        public uint UnitMask;
        public short Flags;
    }
}
