using System.Diagnostics;
using DriveMedic.Core.Abstractions;
using DriveMedic.Core.Models;

namespace DriveMedic.Infrastructure.Services;

/// <summary>
/// Read-only surface scanner timing block reads to classify Readable / Slow / Unreadable regions.
/// Never writes or attempts destructive sector remapping.
/// </summary>
public sealed class SurfaceScanService
{
    private readonly IStorageService _storage;

    public SurfaceScanService(IStorageService storage)
    {
        _storage = storage;
    }

    public async Task<SurfaceScanResult> ScanAsync(
        uint deviceNumber,
        ulong totalBytes,
        int gridBlocks = 128,
        double slowThresholdMs = 250.0,
        IProgress<double>? progress = null,
        CancellationToken ct = default)
    {
        gridBlocks = Math.Max(1, gridBlocks);
        var blocks = Enumerable.Repeat(SurfaceBlockState.NotTested, gridBlocks).ToList();
        var errors = new List<string>();
        var latencies = new List<double>();
        int readable = 0, slow = 0, unreadable = 0;
        ulong scannedBytes = 0;
        bool cancelled = false;

        const uint sectorSize = 512u;
        const uint sampleBytes = 64 * 1024;
        ulong step = totalBytes > 0 ? Math.Max(4096UL, totalBytes / (ulong)gridBlocks) : 1024UL * 1024;
        step = Math.Max(4096UL, (step / sectorSize) * sectorSize);

        try
        {
            for (int i = 0; i < gridBlocks; i++)
            {
                ct.ThrowIfCancellationRequested();
                ulong offset = (ulong)i * step;
                if (totalBytes > 0 && offset + sampleBytes > totalBytes) break;

                var sw = Stopwatch.StartNew();
                var res = await _storage.ReadSectorsReadOnlyAsync(deviceNumber, offset, sampleBytes, ct);
                sw.Stop();

                if (!res.Succeeded || res.Value is null || res.Value.Length == 0)
                {
                    blocks[i] = SurfaceBlockState.Unreadable;
                    unreadable++;
                    errors.Add($"Offset 0x{offset:X}: {res.ErrorMessage}");
                }
                else
                {
                    scannedBytes += (ulong)res.Value.Length;
                    if (sw.Elapsed.TotalMilliseconds >= slowThresholdMs)
                    {
                        blocks[i] = SurfaceBlockState.Slow;
                        slow++;
                        latencies.Add(sw.Elapsed.TotalMilliseconds);
                    }
                    else
                    {
                        blocks[i] = SurfaceBlockState.Readable;
                        readable++;
                        latencies.Add(sw.Elapsed.TotalMilliseconds);
                    }
                }

                progress?.Report((double)(i + 1) / gridBlocks);
            }
        }
        catch (OperationCanceledException)
        {
            cancelled = true;
        }

        return new SurfaceScanResult
        {
            DeviceNumber = deviceNumber,
            TotalBytes = totalBytes,
            ScannedBytes = scannedBytes,
            TotalBlocks = gridBlocks,
            ReadableBlocks = readable,
            SlowBlocks = slow,
            UnreadableBlocks = unreadable,
            AvgReadLatencyMs = latencies.Count > 0 ? Math.Round(latencies.Average(), 2) : 0,
            WasCancelled = cancelled,
            BlockMap = blocks,
            ErrorRanges = errors
        };
    }
}
