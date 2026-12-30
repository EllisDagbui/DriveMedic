using DriveMedic.Core.Models;
using DriveMedic.Core.Services;

namespace DriveMedic.Infrastructure.Services;

/// <summary>
/// Non-destructive fake capacity & data integrity verification using uniquely keyed
/// deterministic blocks written to a dedicated temporary file, read back, and compared byte-for-byte.
/// </summary>
public sealed class CapacityIntegrityService
{
    public async Task<CapacityVerifyResult> VerifyAsync(
        string targetDirectory,
        ulong testSizeBytes,
        int blockSizeBytes = 1024 * 1024,
        IProgress<double>? progress = null,
        CancellationToken ct = default)
    {
        Directory.CreateDirectory(targetDirectory);
        var tempFile = Path.Combine(targetDirectory, $".drivemedic-verify-{Guid.NewGuid():N}.tmp");
        var details = new List<string>();
        ulong advertisedBytes = 0;
        try
        {
            var root = Path.GetPathRoot(targetDirectory);
            if (!string.IsNullOrEmpty(root))
                advertisedBytes = (ulong)Math.Max(0, new DriveInfo(root).TotalSize);
        }
        catch
        {
            // Keep 0 if root stats unavailable
        }

        uint seed = (uint)Random.Shared.NextInt64(1, uint.MaxValue);
        var block = new byte[Math.Max(4096, blockSizeBytes)];
        ulong blockCount = Math.Max(1, testSizeBytes / (ulong)block.Length);
        ulong tested = 0, verified = 0, mismatches = 0, unreadable = 0;
        bool cancelled = false;
        bool cleanedUp = false;

        try
        {
            // Phase 1: Write uniquely keyed blocks
            await using (var fs = new FileStream(tempFile, FileMode.CreateNew, FileAccess.Write, FileShare.None, block.Length, FileOptions.WriteThrough))
            {
                for (ulong i = 0; i < blockCount; i++)
                {
                    ct.ThrowIfCancellationRequested();
                    CapacityPatternCodec.FillBlock(block, seed, i);
                    await fs.WriteAsync(block, ct);
                    tested += (ulong)block.Length;
                    progress?.Report((double)(i + 1) / (blockCount * 2));
                }
                await fs.FlushAsync(ct);
            }

            // Phase 2: Read back and verify every block
            await using (var fs = new FileStream(tempFile, FileMode.Open, FileAccess.Read, FileShare.Read, block.Length, FileOptions.SequentialScan))
            {
                for (ulong i = 0; i < blockCount; i++)
                {
                    ct.ThrowIfCancellationRequested();
                    try
                    {
                        int read = 0;
                        while (read < block.Length)
                        {
                            int n = await fs.ReadAsync(block.AsMemory(read, block.Length - read), ct);
                            if (n == 0) break;
                            read += n;
                        }
                        if (read != block.Length)
                        {
                            unreadable++;
                            details.Add($"Block {i} short read ({read}/{block.Length} bytes).");
                        }
                        else if (CapacityPatternCodec.VerifyBlock(block, seed, i, out int mismatchOffset))
                        {
                            verified += (ulong)block.Length;
                        }
                        else
                        {
                            mismatches++;
                            if (details.Count < 25)
                                details.Add($"Data mismatch in block {i} at offset {mismatchOffset} (possible fake capacity wrap-around or corruption).");
                        }
                    }
                    catch (IOException ex)
                    {
                        unreadable++;
                        if (details.Count < 25)
                            details.Add($"Read failure on block {i}: {ex.Message}");
                    }
                    progress?.Report(0.5 + (double)(i + 1) / (blockCount * 2));
                }
            }
        }
        catch (OperationCanceledException)
        {
            cancelled = true;
            details.Add("Verification cancelled by user.");
        }
        finally
        {
            try
            {
                if (File.Exists(tempFile)) File.Delete(tempFile);
                cleanedUp = !File.Exists(tempFile);
            }
            catch
            {
                cleanedUp = false;
            }
        }

        if (verified < advertisedBytes)
            details.Add($"Scope note: only {verified / (1024 * 1024)} MiB was tested; remaining free/used capacity is unverified.");

        return new CapacityVerifyResult
        {
            TargetDirectory = targetDirectory,
            AdvertisedVolumeBytes = advertisedBytes,
            TestedBytes = tested,
            VerifiedBytes = verified,
            MismatchBlocks = mismatches,
            UnreadableBlocks = unreadable,
            SuspiciousCapacityDetected = mismatches > 0 || unreadable > 0,
            WasCancelled = cancelled,
            TempFileCleanedUp = cleanedUp,
            Details = details
        };
    }
}
