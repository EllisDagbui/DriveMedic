using System.Diagnostics;
using DriveMedic.Core.Models;

namespace DriveMedic.Infrastructure.Services;

/// <summary>
/// Safe, non-destructive storage benchmarking using explicitly created temporary files.
/// Never overwrites user files and always deletes the temporary file on completion or cancellation.
/// </summary>
public sealed class BenchmarkService
{
    public async Task<BenchmarkResult> RunBenchmarkAsync(
        BenchmarkConfig config,
        IProgress<BenchmarkSample>? progress = null,
        CancellationToken ct = default)
    {
        Directory.CreateDirectory(config.TargetDirectory);
        var tempFile = Path.Combine(config.TargetDirectory, $".drivemedic-bench-{Guid.NewGuid():N}.tmp");
        var samples = new List<BenchmarkSample>();
        var totalSw = Stopwatch.StartNew();
        double? seqWrite = null, seqRead = null, randReadIops = null, randWriteIops = null;
        double? avgLatencyMs = null, initSustained = null, finalSustained = null;
        var cancelled = false;
        var cleanedUp = false;
        var block = new byte[Math.Max(65536, config.BlockSizeBytes)];
        Random.Shared.NextBytes(block);

        try
        {
            var blockCount = Math.Max(4, (int)(config.TestSizeBytes / (ulong)block.Length));

            if (config.RunWriteTests)
            {
                await using (var fs = new FileStream(tempFile, FileMode.CreateNew, FileAccess.Write, FileShare.None, block.Length, FileOptions.WriteThrough))
                {
                    var sw = Stopwatch.StartNew();
                    long written = 0;
                    for (int i = 0; i < blockCount; i++)
                    {
                        ct.ThrowIfCancellationRequested();
                        var stepSw = Stopwatch.StartNew();
                        await fs.WriteAsync(block, ct);
                        await fs.FlushAsync(ct);
                        stepSw.Stop();
                        written += block.Length;

                        var mbps = (written / (1024.0 * 1024.0)) / Math.Max(0.001, sw.Elapsed.TotalSeconds);
                        var sample = new BenchmarkSample(totalSw.Elapsed.TotalSeconds, Math.Round(mbps, 2), Math.Round(stepSw.Elapsed.TotalMilliseconds, 2), "Sequential Write");
                        samples.Add(sample);
                        progress?.Report(sample);
                    }
                    sw.Stop();
                    seqWrite = Math.Round((written / (1024.0 * 1024.0)) / Math.Max(0.001, sw.Elapsed.TotalSeconds), 2);
                }
            }

            if (File.Exists(tempFile))
            {
                await using (var fs = new FileStream(tempFile, FileMode.Open, FileAccess.Read, FileShare.Read, block.Length, FileOptions.SequentialScan))
                {
                    var readBuf = new byte[block.Length];
                    var sw = Stopwatch.StartNew();
                    long totalRead = 0;
                    var latencies = new List<double>();
                    int n;
                    while (true)
                    {
                        ct.ThrowIfCancellationRequested();
                        var stepSw = Stopwatch.StartNew();
                        n = await fs.ReadAsync(readBuf, ct);
                        stepSw.Stop();
                        if (n == 0) break;
                        totalRead += n;
                        latencies.Add(stepSw.Elapsed.TotalMilliseconds);

                        var mbps = (totalRead / (1024.0 * 1024.0)) / Math.Max(0.001, sw.Elapsed.TotalSeconds);
                        var sample = new BenchmarkSample(totalSw.Elapsed.TotalSeconds, Math.Round(mbps, 2), Math.Round(stepSw.Elapsed.TotalMilliseconds, 2), "Sequential Read");
                        samples.Add(sample);
                        progress?.Report(sample);
                    }
                    sw.Stop();
                    seqRead = Math.Round((totalRead / (1024.0 * 1024.0)) / Math.Max(0.001, sw.Elapsed.TotalSeconds), 2);
                    avgLatencyMs = latencies.Count > 0 ? Math.Round(latencies.Average(), 2) : null;
                }

                // Random 4K IOPS sample pass (read)
                var randSize = Math.Clamp(config.RandomBlockSizeBytes, 512, 65536);
                var randBuf = new byte[randSize];
                const int randOps = 256;
                var fileLen = new FileInfo(tempFile).Length;
                if (fileLen >= randSize)
                {
                    var maxOffset = fileLen - randSize;
                    await using (var fs = new FileStream(tempFile, FileMode.Open, FileAccess.Read, FileShare.Read, randSize, FileOptions.RandomAccess))
                    {
                        var sw = Stopwatch.StartNew();
                        for (int i = 0; i < randOps; i++)
                        {
                            ct.ThrowIfCancellationRequested();
                            long off = Random.Shared.NextInt64(0, Math.Max(1, maxOffset / randSize)) * randSize;
                            fs.Position = off;
                            _ = await fs.ReadAsync(randBuf, ct);
                        }
                        sw.Stop();
                        randReadIops = Math.Round(randOps / Math.Max(0.001, sw.Elapsed.TotalSeconds), 1);
                    }

                    if (config.RunWriteTests)
                    {
                        await using var fs = new FileStream(tempFile, FileMode.Open, FileAccess.Write, FileShare.None, randSize, FileOptions.RandomAccess | FileOptions.WriteThrough);
                        var sw = Stopwatch.StartNew();
                        for (int i = 0; i < randOps / 2; i++)
                        {
                            ct.ThrowIfCancellationRequested();
                            long off = Random.Shared.NextInt64(0, Math.Max(1, maxOffset / randSize)) * randSize;
                            fs.Position = off;
                            await fs.WriteAsync(randBuf, ct);
                        }
                        await fs.FlushAsync(ct);
                        sw.Stop();
                        randWriteIops = Math.Round((randOps / 2.0) / Math.Max(0.001, sw.Elapsed.TotalSeconds), 1);
                    }
                }
            }

            if (config.RunSustainedPass && config.RunWriteTests)
            {
                var sustainedSamples = new List<double>();
                await using var fs = new FileStream(tempFile, FileMode.Create, FileAccess.Write, FileShare.None, block.Length, FileOptions.WriteThrough);
                var sw = Stopwatch.StartNew();
                while (sw.Elapsed.TotalSeconds < Math.Clamp(config.SustainedSeconds, 5, 120))
                {
                    ct.ThrowIfCancellationRequested();
                    var stepSw = Stopwatch.StartNew();
                    await fs.WriteAsync(block, ct);
                    await fs.FlushAsync(ct);
                    stepSw.Stop();
                    var mbps = (block.Length / (1024.0 * 1024.0)) / Math.Max(0.001, stepSw.Elapsed.TotalSeconds);
                    sustainedSamples.Add(mbps);
                    var sample = new BenchmarkSample(totalSw.Elapsed.TotalSeconds, Math.Round(mbps, 2), Math.Round(stepSw.Elapsed.TotalMilliseconds, 2), "Sustained Write");
                    samples.Add(sample);
                    progress?.Report(sample);
                }
                if (sustainedSamples.Count >= 2)
                {
                    initSustained = Math.Round(sustainedSamples.Take(Math.Max(1, sustainedSamples.Count / 4)).Average(), 2);
                    finalSustained = Math.Round(sustainedSamples.TakeLast(Math.Max(1, sustainedSamples.Count / 4)).Average(), 2);
                }
            }
        }
        catch (OperationCanceledException)
        {
            cancelled = true;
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

        return new BenchmarkResult
        {
            TargetDirectory = config.TargetDirectory,
            TestSizeBytes = config.TestSizeBytes,
            SeqReadMBps = seqRead,
            SeqWriteMBps = seqWrite,
            RandReadIops = randReadIops,
            RandWriteIops = randWriteIops,
            AvgLatencyMs = avgLatencyMs,
            InitialSustainedMBps = initSustained,
            FinalSustainedMBps = finalSustained,
            Timeline = samples,
            WasCancelled = cancelled,
            TempFileCleanedUp = cleanedUp,
            Notes = !config.RunWriteTests
                ? "Write tests disabled: no temporary test file was created, so read/random passes were skipped."
                : config.RunSustainedPass
                    ? "Note: temporary speed drops during sustained SSD writes commonly indicate SLC cache exhaustion rather than physical damage."
                    : "Executed safely against a dedicated temporary test file."
        };
    }
}
