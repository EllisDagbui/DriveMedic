namespace DriveMedic.Core.Services;

public sealed record FileSignatureSpec(
    string FileType,
    string Extension,
    byte[] HeaderBytes,
    int HeaderOffset,
    byte[]? FooterBytes,
    ulong DefaultMaxSizeBytes);

/// <summary>
/// Read-only magic-byte file signature catalog used by the deep data recovery scanner.
/// </summary>
public static class FileSignatureCatalog
{
    public static IReadOnlyList<FileSignatureSpec> All { get; } =
    [
        new("JPEG Image", ".jpg", [0xFF, 0xD8, 0xFF], 0, [0xFF, 0xD9], 32UL * 1024 * 1024),
        new("PNG Image", ".png", [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A], 0, [0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82], 32UL * 1024 * 1024),
        new("PDF Document", ".pdf", [0x25, 0x50, 0x44, 0x46, 0x2D], 0, [0x25, 0x25, 0x45, 0x4F, 0x46], 64UL * 1024 * 1024),
        new("ZIP / DOCX / XLSX Archive", ".zip", [0x50, 0x4B, 0x03, 0x04], 0, null, 128UL * 1024 * 1024),
        new("GIF Image", ".gif", [0x47, 0x49, 0x46, 0x38], 0, [0x00, 0x3B], 16UL * 1024 * 1024),
        new("BMP Image", ".bmp", [0x42, 0x4D], 0, null, 32UL * 1024 * 1024),
        new("MP4 / MOV Video", ".mp4", [0x66, 0x74, 0x79, 0x70], 4, null, 512UL * 1024 * 1024),
        new("RIFF (WAV / AVI)", ".riff", [0x52, 0x49, 0x46, 0x46], 0, null, 256UL * 1024 * 1024)
    ];

    public static FileSignatureSpec? MatchHeader(ReadOnlySpan<byte> sector, IReadOnlySet<string>? allowedExtensions = null)
    {
        foreach (var sig in All)
        {
            if (allowedExtensions is not null && allowedExtensions.Count > 0 && !allowedExtensions.Contains(sig.Extension))
                continue;
            if (sector.Length < sig.HeaderOffset + sig.HeaderBytes.Length)
                continue;
            if (sector.Slice(sig.HeaderOffset, sig.HeaderBytes.Length).SequenceEqual(sig.HeaderBytes))
                return sig;
        }
        return null;
    }

    public static int FindFooter(ReadOnlySpan<byte> data, byte[] footer)
    {
        if (footer.Length == 0 || data.Length < footer.Length) return -1;
        return data.IndexOf(footer);
    }
}
