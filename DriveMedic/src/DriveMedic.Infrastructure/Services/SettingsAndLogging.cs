using System.Text.Json;
using DriveMedic.Core.Abstractions;
using DriveMedic.Core.Models;

namespace DriveMedic.Infrastructure.Services;

public sealed class JsonSettingsService : ISettingsService
{
    private readonly string _settingsPath;
    private static readonly JsonSerializerOptions SerializerOptions = new() { WriteIndented = true };

    public AppSettings Current { get; private set; } = new();

    public JsonSettingsService(string settingsPath)
    {
        _settingsPath = settingsPath;
    }

    public async Task LoadAsync(CancellationToken ct = default)
    {
        if (!File.Exists(_settingsPath))
        {
            Current = new AppSettings();
            return;
        }

        try
        {
            await using var stream = File.OpenRead(_settingsPath);
            var loaded = await JsonSerializer.DeserializeAsync<AppSettings>(stream, SerializerOptions, ct).ConfigureAwait(false);
            Current = loaded ?? new AppSettings();
        }
        catch (JsonException)
        {
            Current = new AppSettings();
        }
    }

    public async Task SaveAsync(AppSettings settings, CancellationToken ct = default)
    {
        var dir = Path.GetDirectoryName(_settingsPath);
        if (!string.IsNullOrEmpty(dir))
            Directory.CreateDirectory(dir);

        var tempPath = _settingsPath + ".tmp";
        await using (var stream = File.Create(tempPath))
        {
            await JsonSerializer.SerializeAsync(stream, settings, SerializerOptions, ct).ConfigureAwait(false);
        }
        File.Move(tempPath, _settingsPath, overwrite: true);
        Current = settings;
    }
}

public sealed class StructuredFileLogger
{
    private readonly string _logPath;
    private readonly SemaphoreSlim _writeLock = new(1, 1);

    public StructuredFileLogger(string logDirectory)
    {
        Directory.CreateDirectory(logDirectory);
        _logPath = Path.Combine(logDirectory, $"drivemedic-{DateTime.UtcNow:yyyyMMdd}.log");
    }

    public async Task LogAsync(string level, string category, string message, Exception? ex = null)
    {
        var line = JsonSerializer.Serialize(new
        {
            timestampUtc = DateTimeOffset.UtcNow.ToString("O"),
            level,
            category,
            message,
            exception = ex?.ToString()
        });

        await _writeLock.WaitAsync().ConfigureAwait(false);
        try
        {
            await File.AppendAllTextAsync(_logPath, line + Environment.NewLine).ConfigureAwait(false);
        }
        finally
        {
            _writeLock.Release();
        }
    }
}
