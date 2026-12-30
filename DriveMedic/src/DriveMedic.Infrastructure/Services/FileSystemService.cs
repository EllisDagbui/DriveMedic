using System.Diagnostics;
using DriveMedic.Core.Models;

namespace DriveMedic.Infrastructure.Services;

/// <summary>
/// Read-only volume diagnostics and optional explicit Windows chkdsk launcher.
/// Never formats, initializes, or runs destructive repairs automatically.
/// </summary>
public sealed class FileSystemService
{
    public IReadOnlyList<FileSystemDiagnosticReport> InspectMountedVolumes()
    {
        var results = new List<FileSystemDiagnosticReport>();
        foreach (var drive in DriveInfo.GetDrives())
        {
            try
            {
                var findings = new List<string>();
                if (!drive.IsReady)
                {
                    findings.Add("Volume is not ready (media missing, RAW, or locked).");
                    results.Add(new FileSystemDiagnosticReport
                    {
                        VolumeRoot = drive.Name,
                        IsReady = false,
                        Summary = "Not Ready / Potentially RAW",
                        Findings = findings
                    });
                    continue;
                }

                var fs = drive.DriveFormat;
                if (string.Equals(fs, "RAW", StringComparison.OrdinalIgnoreCase))
                    findings.Add("RAW file system detected. Avoid formatting until data recovery has been attempted.");

                results.Add(new FileSystemDiagnosticReport
                {
                    VolumeRoot = drive.Name,
                    Label = drive.VolumeLabel,
                    FileSystem = fs,
                    TotalBytes = (ulong)Math.Max(0, drive.TotalSize),
                    FreeBytes = (ulong)Math.Max(0, drive.AvailableFreeSpace),
                    IsReady = true,
                    IsReadOnly = false,
                    Summary = findings.Count == 0 ? "Volume mounted and accessible." : findings[0],
                    Findings = findings
                });
            }
            catch (Exception ex)
            {
                results.Add(new FileSystemDiagnosticReport
                {
                    VolumeRoot = drive.Name,
                    IsReady = false,
                    Summary = $"Unable to query volume: {ex.Message}",
                    Findings = [ex.Message]
                });
            }
        }
        return results;
    }

    public async Task<FileSystemDiagnosticReport> RunChkdskAsync(string volumeLetter, bool allowRepair, CancellationToken ct = default)
    {
        var target = volumeLetter.TrimEnd('\\');
        if (target.Length == 1) target += ":";
        var args = allowRepair ? $"{target} /f" : target;

        if (!OperatingSystem.IsWindows())
        {
            return new FileSystemDiagnosticReport
            {
                VolumeRoot = target,
                Summary = "chkdsk.exe is only available on Windows 10/11.",
                Findings = ["Run this check on Windows 10/11 x64."]
            };
        }

        var psi = new ProcessStartInfo
        {
            FileName = "chkdsk.exe",
            Arguments = args,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };

        using var proc = Process.Start(psi);
        if (proc is null)
        {
            return new FileSystemDiagnosticReport
            {
                VolumeRoot = target,
                Summary = "Could not start chkdsk.exe.",
                Findings = ["Windows failed to launch chkdsk.exe."]
            };
        }

        // Prevent hanging on interactive prompts such as scheduling boot-time check (Y/N).
        try
        {
            await proc.StandardInput.WriteLineAsync("N");
            proc.StandardInput.Close();
        }
        catch
        {
            // Ignore if process exited before accepting stdin.
        }

        try
        {
            var stdoutTask = proc.StandardOutput.ReadToEndAsync(ct);
            var stderrTask = proc.StandardError.ReadToEndAsync(ct);
            await proc.WaitForExitAsync(ct);
            var stdout = await stdoutTask;
            var stderr = await stderrTask;

            var summary = proc.ExitCode switch
            {
                0 => "No file-system errors found.",
                1 => "Errors found and fixed (or scheduled).",
                2 => "Cleanup performed.",
                3 => "Could not check/repair volume (lock or elevation required).",
                _ => $"chkdsk exited with code {proc.ExitCode}."
            };

            return new FileSystemDiagnosticReport
            {
                VolumeRoot = target,
                NativeCheckExitCode = proc.ExitCode,
                Summary = summary,
                RawOutput = string.IsNullOrWhiteSpace(stderr) ? stdout : $"{stdout}\n{stderr}",
                Findings = [summary]
            };
        }
        catch (OperationCanceledException)
        {
            try { if (!proc.HasExited) proc.Kill(entireProcessTree: true); } catch { }
            throw;
        }
    }
}
