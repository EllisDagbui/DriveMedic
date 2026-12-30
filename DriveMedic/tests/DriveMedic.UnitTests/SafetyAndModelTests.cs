using DriveMedic.Core.Models;
using DriveMedic.Core.Safety;
using DriveMedic.Data;
using Xunit;

namespace DriveMedic.UnitTests;

public sealed class SafetyAndModelTests
{
    [Fact]
    public void SimpleMode_BlocksDestructiveOperations()
    {
        var policy = new SafetyPolicyService();
        Assert.False(policy.IsOperationPermittedInMode("format-partition", OperatingMode.Simple, isDestructive: true));
        Assert.True(policy.IsOperationPermittedInMode("smart-read", OperatingMode.Simple, isDestructive: false));
    }

    [Fact]
    public void AdvancedMode_PermitsExplicitlyGuardedDestructiveOperations()
    {
        var policy = new SafetyPolicyService();
        Assert.True(policy.IsOperationPermittedInMode("disk-clone", OperatingMode.Advanced, isDestructive: true));
    }

    [Fact]
    public void SerialNumber_MaskingProtectsPrivacy()
    {
        var dev = new StorageDeviceInfo
        {
            DeviceNumber = 0,
            DevicePath = @"\\.\PhysicalDrive0",
            SerialNumber = "S5GXNF0R123456"
        };
        Assert.Equal("**********3456", dev.GetSerialDisplay(maskSerial: true));
        Assert.Equal("S5GXNF0R123456", dev.GetSerialDisplay(maskSerial: false));
    }

    [Fact]
    public void HealthDiagnostics_DefaultsAllAttributesToNull()
    {
        var health = new DeviceHealthDiagnostics { DeviceNumber = 0 };
        Assert.Null(health.TemperatureCelsius);
        Assert.Null(health.PowerOnHours);
        Assert.Null(health.PercentageUsed);
        Assert.Null(health.AvailableSparePercent);
        Assert.Null(health.MediaIntegrityErrors);
    }

    [Fact]
    public async Task SqliteHistoryRepository_PersistsAndRetrievesRecords()
    {
        var tempDb = Path.Combine(Path.GetTempPath(), $"drivemedic-test-{Guid.NewGuid():N}.db");
        try
        {
            var repo = new SqliteHistoryRepository(tempDb);
            await repo.InitializeAsync();
            await repo.AddRecordAsync(new DiagnosticHistoryRecord
            {
                OperationType = "DeviceEnumeration",
                TargetDevicePath = @"\\.\PhysicalDrive0",
                Outcome = "Succeeded",
                Summary = "Mocked read-only test record",
                WasReadOnly = true
            });

            var rows = await repo.GetRecentAsync(10);
            Assert.Single(rows);
            Assert.Equal("DeviceEnumeration", rows[0].OperationType);
            Assert.True(rows[0].WasReadOnly);
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            foreach (var suffix in new[] { string.Empty, "-wal", "-shm" })
            {
                var path = tempDb + suffix;
                if (File.Exists(path)) File.Delete(path);
            }
        }
    }
}
