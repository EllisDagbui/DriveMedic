using DriveMedic.Core.Abstractions;
using DriveMedic.Core.Models;
using Microsoft.Data.Sqlite;

namespace DriveMedic.Data;

/// <summary>
/// SQLite repository using WAL mode, parameterized queries, and schema versioning.
/// </summary>
public sealed class SqliteHistoryRepository : IHistoryRepository
{
    private readonly string _connectionString;
    private readonly SemaphoreSlim _initLock = new(1, 1);
    private bool _initialized;

    public SqliteHistoryRepository(string databasePath)
    {
        if (string.IsNullOrWhiteSpace(databasePath))
            throw new ArgumentException("Database path must not be empty.", nameof(databasePath));

        var directory = Path.GetDirectoryName(databasePath);
        if (!string.IsNullOrEmpty(directory))
            Directory.CreateDirectory(directory);

        _connectionString = new SqliteConnectionStringBuilder
        {
            DataSource = databasePath,
            Mode = SqliteOpenMode.ReadWriteCreate,
            Cache = SqliteCacheMode.Shared
        }.ToString();
    }

    public async Task InitializeAsync(CancellationToken ct = default)
    {
        if (_initialized) return;
        await _initLock.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (_initialized) return;
            await using var conn = new SqliteConnection(_connectionString);
            await conn.OpenAsync(ct).ConfigureAwait(false);

            const string sql = """
                PRAGMA journal_mode = WAL;
                PRAGMA foreign_keys = ON;

                CREATE TABLE IF NOT EXISTS SchemaVersion (
                    Version INTEGER PRIMARY KEY,
                    AppliedAtUtc TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS DiagnosticHistory (
                    Id INTEGER PRIMARY KEY AUTOINCREMENT,
                    OperationType TEXT NOT NULL,
                    TargetDevicePath TEXT NOT NULL,
                    Outcome TEXT NOT NULL,
                    Summary TEXT NOT NULL,
                    WasReadOnly INTEGER NOT NULL,
                    TimestampUtc TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS IX_DiagnosticHistory_Timestamp
                    ON DiagnosticHistory(TimestampUtc DESC);

                INSERT OR IGNORE INTO SchemaVersion (Version, AppliedAtUtc)
                VALUES (1, @appliedAt);
                """;

            await using var cmd = conn.CreateCommand();
            cmd.CommandText = sql;
            cmd.Parameters.AddWithValue("@appliedAt", DateTimeOffset.UtcNow.ToString("O"));
            await cmd.ExecuteNonQueryAsync(ct).ConfigureAwait(false);
            _initialized = true;
        }
        finally
        {
            _initLock.Release();
        }
    }

    public async Task AddRecordAsync(DiagnosticHistoryRecord record, CancellationToken ct = default)
    {
        await InitializeAsync(ct).ConfigureAwait(false);
        await using var conn = new SqliteConnection(_connectionString);
        await conn.OpenAsync(ct).ConfigureAwait(false);

        const string sql = """
            INSERT INTO DiagnosticHistory
                (OperationType, TargetDevicePath, Outcome, Summary, WasReadOnly, TimestampUtc)
            VALUES
                (@operationType, @targetDevicePath, @outcome, @summary, @wasReadOnly, @timestampUtc);
            """;

        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        cmd.Parameters.AddWithValue("@operationType", record.OperationType);
        cmd.Parameters.AddWithValue("@targetDevicePath", record.TargetDevicePath);
        cmd.Parameters.AddWithValue("@outcome", record.Outcome);
        cmd.Parameters.AddWithValue("@summary", record.Summary);
        cmd.Parameters.AddWithValue("@wasReadOnly", record.WasReadOnly ? 1 : 0);
        cmd.Parameters.AddWithValue("@timestampUtc", record.TimestampUtc.ToUniversalTime().ToString("O"));
        await cmd.ExecuteNonQueryAsync(ct).ConfigureAwait(false);
    }

    public async Task<IReadOnlyList<DiagnosticHistoryRecord>> GetRecentAsync(int limit = 100, CancellationToken ct = default)
    {
        await InitializeAsync(ct).ConfigureAwait(false);
        var clamped = Math.Clamp(limit, 1, 1000);
        var results = new List<DiagnosticHistoryRecord>(clamped);

        await using var conn = new SqliteConnection(_connectionString);
        await conn.OpenAsync(ct).ConfigureAwait(false);

        const string sql = """
            SELECT Id, OperationType, TargetDevicePath, Outcome, Summary, WasReadOnly, TimestampUtc
            FROM DiagnosticHistory
            ORDER BY Id DESC
            LIMIT @limit;
            """;

        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        cmd.Parameters.AddWithValue("@limit", clamped);

        await using var reader = await cmd.ExecuteReaderAsync(ct).ConfigureAwait(false);
        while (await reader.ReadAsync(ct).ConfigureAwait(false))
        {
            results.Add(new DiagnosticHistoryRecord
            {
                Id = reader.GetInt64(0),
                OperationType = reader.GetString(1),
                TargetDevicePath = reader.GetString(2),
                Outcome = reader.GetString(3),
                Summary = reader.GetString(4),
                WasReadOnly = reader.GetInt64(5) == 1,
                TimestampUtc = DateTimeOffset.Parse(reader.GetString(6), System.Globalization.CultureInfo.InvariantCulture)
            });
        }

        return results;
    }
}
