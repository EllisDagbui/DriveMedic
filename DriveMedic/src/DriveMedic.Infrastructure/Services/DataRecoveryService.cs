using System.Runtime.InteropServices;
using DriveMedic.Core.Abstractions;
using DriveMedic.Core.Models;
using DriveMedic.Core.Services;
using Microsoft.Win32.SafeHandles;

namespace DriveMedic.Infrastructure.Services;

/// <summary>
/// Strictly read-only signature-based file carving scanner.
/// Recovery destinations are validated to prevent writing back onto the source device.
/// </summary>
public sealed class DataRecoveryService
{
    private readonly IStorageService _storage;

    public DataRecoveryService(IStorageService storage)
    {
        _storage = storage;
    }

    public async Task<IReadOnlyList<RecoverableFileEntry>> ScanSignaturesAsync(
        uint deviceNumber,
        ulong scanLimitBytes,
        IReadOnlySet<string>? allowedExtensions = null,
        IProgress<double>? progress = null,
        CancellationToken ct = default)
    {
        var results = new List<RecoverableFileEntry>();
        const uint chunkSize = 1024 * 1024; // 1 MiB
        ulong offset = 0;
        ulong maxScan = Math.Max(chunkSize, scanLimitBytes);

        while (offset < maxScan && results.Count < 500)
        {
            ct.ThrowIfCancellationRequested();
            var readResult = await _storage.ReadSectorsReadOnlyAsync(deviceNumber, offset, chunkSize, ct);
            if (!readResult.Succeeded || readResult.Value is null || readResult.Value.Length == 0)
                break;

            var data = readResult.Value;
            for (int pos = 0; pos + 512 <= data.Length; pos += 512)
            {
                var sig = FileSignatureCatalog.MatchHeader(data.AsSpan(pos, 512), allowedExtensions);
                if (sig is null) continue;

                ulong estSize = sig.DefaultMaxSizeBytes;
                if (sig.FooterBytes is not null)
                {
                    int footerIdx = FileSignatureCatalog.FindFooter(data.AsSpan(pos), sig.FooterBytes);
                    if (footerIdx > 0)
                        estSize = (ulong)(footerIdx + sig.FooterBytes.Length);
                }

                results.Add(new RecoverableFileEntry
                {
                    Id = $"carved-{offset + (ulong)pos:X}",
                    FileType = sig.FileType,
                    Extension = sig.Extension,
                    ByteOffset = offset + (ulong)pos,
                    EstimatedSizeBytes = estSize,
                    Confidence = "Header signature match",
                    Notes = "Source opened read-only. On SSDs, TRIM may leave erased regions zeroed."
                });
                if (results.Count >= 500) break;
            }

            offset += (ulong)data.Length;
            progress?.Report(Math.Min(1.0, (double)offset / maxScan));
        }

        return results;
    }

    /// <summary>
    /// On Windows, queries IOCTL_VOLUME_GET_VOLUME_DISK_EXTENTS to check whether
    /// destinationDirectory resides on the same physical disk as sourceDeviceNumber.
    /// </summary>
    public static bool IsDestinationOnSamePhysicalDisk(uint sourceDeviceNumber, string destinationDirectory)
    {
        if (!OperatingSystem.IsWindows()) return false;
        try
        {
            var full = Path.GetFullPath(destinationDirectory);
            var root = Path.GetPathRoot(full);
            if (string.IsNullOrWhiteSpace(root)) return false;

            var driveSpec = root.TrimEnd('\\');
            if (driveSpec.Length == 2 && driveSpec[1] == ':')
            {
                var volumePath = $@"\\.\{driveSpec}";
                using var handle = VolumeInterop.CreateVolumeHandle(volumePath);
                if (handle is not null && !handle.IsInvalid)
                {
                    const uint ioctlVolumeGetVolumeDiskExtents = 0x00560000;
                    var outBuf = new byte[1024];
                    if (VolumeInterop.DeviceIoControl(
                            handle, ioctlVolumeGetVolumeDiskExtents, null, 0, outBuf, (uint)outBuf.Length, out uint bytesReturned, nint.Zero)
                        && bytesReturned >= 8)
                    {
                        uint count = BitConverter.ToUInt32(outBuf, 0);
                        for (uint i = 0; i < count && (8 + (i + 1) * 24) <= bytesReturned; i++)
                        {
                            uint diskNumber = BitConverter.ToUInt32(outBuf, (int)(8 + i * 24));
                            if (diskNumber == sourceDeviceNumber) return true;
                        }
                    }
                }
            }
        }
        catch
        {
            // Unable to determine mapping safely; caller still receives confirmation notice.
        }
        return false;
    }

    public async Task<bool> RecoverEntryAsync(
        uint sourceDeviceNumber,
        RecoverableFileEntry entry,
        string destinationDirectory,
        CancellationToken ct = default)
    {
        if (IsDestinationOnSamePhysicalDisk(sourceDeviceNumber, destinationDirectory))
        {
            throw new InvalidOperationException(
                $"Recovery destination '{destinationDirectory}' is on the same physical disk (PhysicalDrive{sourceDeviceNumber}) as the source. Select a different physical drive to avoid overwriting recoverable data.");
        }

        Directory.CreateDirectory(destinationDirectory);
        const uint maxSingleRead = 16u * 1024u * 1024u;
        const uint sectorSize = 512u;

        var targetLen = (uint)Math.Min(entry.EstimatedSizeBytes, maxSingleRead);
        if (targetLen == 0) return false;

        // Windows raw PhysicalDrive reads require sector-aligned byte counts and offsets.
        var alignedOffset = (entry.ByteOffset / sectorSize) * sectorSize;
        var leadingSkip = (int)(entry.ByteOffset - alignedOffset);
        var alignedLen = (uint)Math.Min(
            maxSingleRead,
            (((uint)leadingSkip + targetLen + sectorSize - 1u) / sectorSize) * sectorSize);

        var readResult = await _storage.ReadSectorsReadOnlyAsync(sourceDeviceNumber, alignedOffset, alignedLen, ct);
        if (!readResult.Succeeded || readResult.Value is null || readResult.Value.Length <= leadingSkip)
            return false;

        var copyLen = Math.Min((int)targetLen, readResult.Value.Length - leadingSkip);
        var payload = new byte[copyLen];
        Buffer.BlockCopy(readResult.Value, leadingSkip, payload, 0, copyLen);

        var outPath = Path.Combine(destinationDirectory, $"{entry.Id}{entry.Extension}");
        await File.WriteAllBytesAsync(outPath, payload, ct);
        return true;
    }

    private static class VolumeInterop
    {
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern SafeFileHandle CreateFileW(
            string lpFileName,
            uint dwDesiredAccess,
            uint dwShareMode,
            nint lpSecurityAttributes,
            uint dwCreationDisposition,
            uint dwFlagsAndAttributes,
            nint hTemplateFile);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool DeviceIoControl(
            SafeFileHandle hDevice,
            uint dwIoControlCode,
            byte[]? lpInBuffer,
            uint nInBufferSize,
            byte[] lpOutBuffer,
            uint nOutBufferSize,
            out uint lpBytesReturned,
            nint lpOverlapped);

        public static SafeFileHandle? CreateVolumeHandle(string volumePath)
        {
            const uint fileShareRead = 0x1;
            const uint fileShareWrite = 0x2;
            const uint openExisting = 3;
            return CreateFileW(volumePath, 0, fileShareRead | fileShareWrite, nint.Zero, openExisting, 0, nint.Zero);
        }
    }
}
