using System.Security.Cryptography;

namespace DriveMedic.Core.Services;

/// <summary>
/// Deterministic keyed pattern generator and verifier for non-destructive fake capacity
/// detection and data integrity verification. Catches zero-filled regions, wrap-around
/// aliasing (where a fake flash drive maps later LBAs onto earlier physical blocks),
/// and single-bit corruption.
/// </summary>
public static class CapacityPatternCodec
{
    public static void FillBlock(Span<byte> buffer, uint sessionSeed, ulong blockIndex)
    {
        Span<byte> header = stackalloc byte[16];
        BitConverter.TryWriteBytes(header[..4], sessionSeed);
        BitConverter.TryWriteBytes(header[4..12], blockIndex);
        BitConverter.TryWriteBytes(header[12..16], 0x444D5631u); // "DMV1"

        ulong state = sessionSeed ^ (blockIndex * 0x9E3779B97F4A7C15UL) ^ 0xD1B54A32D192ED03UL;
        int offset = 0;

        if (buffer.Length >= header.Length)
        {
            header.CopyTo(buffer[..header.Length]);
            offset = header.Length;
        }

        while (offset + 8 <= buffer.Length)
        {
            state += 0x9E3779B97F4A7C15UL;
            ulong z = state;
            z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9UL;
            z = (z ^ (z >> 27)) * 0x94D049BB133111EBUL;
            z ^= (z >> 31);
            BitConverter.TryWriteBytes(buffer.Slice(offset, 8), z);
            offset += 8;
        }

        while (offset < buffer.Length)
        {
            buffer[offset] = (byte)((state >> ((offset & 7) * 8)) & 0xFF);
            offset++;
        }
    }

    public static bool VerifyBlock(ReadOnlySpan<byte> actual, uint sessionSeed, ulong blockIndex, out int firstMismatchOffset)
    {
        var expected = new byte[actual.Length];
        FillBlock(expected, sessionSeed, blockIndex);
        for (int i = 0; i < actual.Length; i++)
        {
            if (actual[i] != expected[i])
            {
                firstMismatchOffset = i;
                return false;
            }
        }
        firstMismatchOffset = -1;
        return true;
    }

    public static string ComputeSha256Hex(ReadOnlySpan<byte> data) =>
        Convert.ToHexString(SHA256.HashData(data));
}
