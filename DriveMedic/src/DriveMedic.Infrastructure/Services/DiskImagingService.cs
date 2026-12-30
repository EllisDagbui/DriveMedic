using System.Security.Cryptography;
using DriveMedic.Core.Abstractions;
using DriveMedic.Core.Models;

namespace DriveMedic.Infrastructure.Services;

/// <summary>
/// Read-only raw disk imaging with SHA-256 verification and explicit unreadable-region logging.
/// Never silently skips failed sectors.
/// </summary>
public sealed class DiskImagingService
{
    private readonly IStorageService _storage;

    public DiskImagingService(IStorageService storage)
    {
        _storage = storage;
    }

    public async Task<DiskImageResult> CreateImageAsync(
        uint sourceDeviceNumber,
        ulong bytesToImage,
        string destinationFilePath,
        IProgress<double>? progress = null,
        CancellationToken ct = default)
    {
        var dir = Path.GetDirectoryName(destinationFilePath);
        if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);

        const uint chunkSize = 1024 * 1024;
        ulong offset = 0;
        ulong unreadable = 0;
        var errors = new List<string>();
        bool cancelled = false;

        using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        await using var outStream = new FileStream(destinationFilePath, FileMode.CreateNew, FileAccess.Write, FileShare.None, (int)chunkSize);

        try
        {
            const uint sectorSize = 512u;
            while (offset < bytesToImage)
            {
                ct.ThrowIfCancellationRequested();
                uint req = (uint)Math.Min(chunkSize, bytesToImage - offset);
                uint alignedReq = ((req + sectorSize - 1u) / sectorSize) * sectorSize;
                var read = await _storage.ReadSectorsReadOnlyAsync(sourceDeviceNumber, offset, alignedReq, ct);
                byte[] block;
                if (!read.Succeeded || read.Value is null || read.Value.Length == 0)
                {
                    unreadable++;
                    errors.Add($"Unreadable region at offset 0x{offset:X} ({req} bytes): {read.ErrorMessage}");
                    block = new byte[req]; // Zero-fill while explicitly logging failure
                }
                else if (read.Value.Length > req)
                {
                    block = new byte[req];
                    Buffer.BlockCopy(read.Value, 0, block, 0, (int)req);
                }
                else
                {
                    block = read.Value;
                }

                await outStream.WriteAsync(block, ct);
                sha.AppendData(block);
                offset += (ulong)block.Length;
                progress?.Report(Math.Min(1.0, (double)offset / bytesToImage));
            }
            await outStream.FlushAsync(ct);
        }
        catch (OperationCanceledException)
        {
            cancelled = true;
        }

        var hashHex = Convert.ToHexString(sha.GetHashAndReset());
        return new DiskImageResult
        {
            SourceDeviceNumber = sourceDeviceNumber,
            DestinationPath = destinationFilePath,
            BytesImaged = offset,
            UnreadableRegions = unreadable,
            Sha256Hex = hashHex,
            Verified = !cancelled && unreadable == 0,
            WasCancelled = cancelled,
            ReadErrors = errors
        };
    }
}
