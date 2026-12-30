using DriveMedic.Core.Models;
using DriveMedic.Core.Services;
using Xunit;

namespace DriveMedic.UnitTests;

public sealed class CoreLogicTests
{
    [Fact]
    public void HealthAnalyzer_FlagsNvmeCriticalWarningAsDeviceReported()
    {
        var dev = new StorageDeviceInfo { DeviceNumber = 0, DevicePath = @"\\.\PhysicalDrive0", Model = "Test NVMe" };
        var health = new DeviceHealthDiagnostics
        {
            DeviceNumber = 0,
            SmartSupported = true,
            DiagnosticSource = "NVMe Log Page 0x02",
            CriticalWarningFlags = 0x04,
            TemperatureCelsius = 42
        };
        var result = HealthAnalyzer.Analyze(dev, health, 60);
        Assert.Equal(HealthSeverity.Critical, result.OverallSeverity);
        Assert.True(result.HasDeviceReportedWarning);
        Assert.True(result.RequiresAttention);
    }

    [Fact]
    public void HealthAnalyzer_NeverFabricatesUnavailableHealth()
    {
        var dev = new StorageDeviceInfo { DeviceNumber = 1, DevicePath = @"\\.\PhysicalDrive1", Model = "USB Drive" };
        var result = HealthAnalyzer.Analyze(dev, null, 60);
        Assert.Equal(HealthSeverity.Unknown, result.OverallSeverity);
        Assert.Equal("Unavailable", result.SummaryLabel);
        Assert.False(result.HasDeviceReportedWarning);
    }

    [Fact]
    public void CapacityPatternCodec_DetectsSingleBitFlip()
    {
        var block = new byte[4096];
        CapacityPatternCodec.FillBlock(block, 0x12345678u, 7);
        Assert.True(CapacityPatternCodec.VerifyBlock(block, 0x12345678u, 7, out var okOffset));
        Assert.Equal(-1, okOffset);

        block[513] ^= 0x01;
        Assert.False(CapacityPatternCodec.VerifyBlock(block, 0x12345678u, 7, out var badOffset));
        Assert.Equal(513, badOffset);
    }

    [Fact]
    public void FileSignatureCatalog_MatchesPdfAndPngHeaders()
    {
        var pdf = new byte[] { 0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x37 };
        Assert.Equal(".pdf", FileSignatureCatalog.MatchHeader(pdf)?.Extension);

        var png = new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00 };
        Assert.Equal(".png", FileSignatureCatalog.MatchHeader(png)?.Extension);
    }

    [Fact]
    public void PartitionTableParser_ParsesMbrAndComputesUnallocatedSpace()
    {
        var lba0 = new byte[512];
        var lba1 = new byte[512];
        lba0[510] = 0x55;
        lba0[511] = 0xAA;
        lba0[446] = 0x80; // bootable
        lba0[446 + 4] = 0x07; // NTFS
        BitConverter.TryWriteBytes(lba0.AsSpan(446 + 8, 4), 2048u);
        BitConverter.TryWriteBytes(lba0.AsSpan(446 + 12, 4), 204800u);

        var layout = PartitionTableParser.ParseBootSectors(0, 512UL * 1024 * 1024, lba0, lba1);
        Assert.Equal(PartitionStyleKind.Mbr, layout.Style);
        Assert.Contains(layout.Partitions, p => !p.IsUnallocated && p.IsBootable);
        Assert.Contains(layout.Partitions, p => p.IsUnallocated);
    }

    [Fact]
    public void ReportFormatter_ProducesValidPdfHeaderAndCsv()
    {
        var pdf = ReportFormatter.BuildSimplePdf("DriveMedic Report", ["Line 1", "Line 2"]);
        var text = System.Text.Encoding.ASCII.GetString(pdf);
        Assert.StartsWith("%PDF-1.4", text);
        Assert.Contains("%%EOF", text);

        var csv = ReportFormatter.BuildCsvHistory([new DiagnosticHistoryRecord { OperationType = "Test", Outcome = "Succeeded", Summary = "a, b" }]);
        Assert.Contains("\"a, b\"", csv);
    }
}
