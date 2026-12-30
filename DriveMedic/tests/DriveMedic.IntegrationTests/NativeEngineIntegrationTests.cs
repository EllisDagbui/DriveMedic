using DriveMedic.Infrastructure.Services;
using Xunit;

namespace DriveMedic.IntegrationTests;

public sealed class NativeEngineIntegrationTests
{
    [Fact]
    public void EngineStatus_NeverThrowsWhenNativeDllMissingOrNonWindows()
    {
        var service = new NativeStorageService();
        var status = service.GetEngineStatus();
        Assert.NotNull(status);
        Assert.False(string.IsNullOrWhiteSpace(status.Message));
    }

    [Fact]
    public async Task EnumerateDevices_StrictlyReadOnly_NeverThrows()
    {
        var service = new NativeStorageService();
        var result = await service.EnumerateDevicesAsync();
        Assert.NotNull(result);
        if (!result.Succeeded)
        {
            Assert.False(string.IsNullOrWhiteSpace(result.ErrorMessage));
        }
    }
}
