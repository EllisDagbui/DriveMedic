using System.Globalization;
using System.Text;
using DriveMedic.Core.Models;
using DriveMedic.Core.Safety;

namespace DriveMedic.Core.Services;

/// <summary>
/// Exports genuine DriveMedic diagnostic data into CSV, TXT, and minimal standards-compliant PDF 1.4
/// without requiring third-party native PDF libraries.
/// </summary>
public static class ReportFormatter
{
    public static string BuildTextReport(
        OperatingMode mode,
        string engineMessage,
        IReadOnlyList<StorageDeviceInfo> devices,
        IReadOnlyList<DiagnosticHistoryRecord> history,
        bool maskSerials)
    {
        var sb = new StringBuilder();
        sb.AppendLine("DRIVEMEDIC DIAGNOSTIC REPORT");
        sb.AppendLine($"Generated (UTC): {DateTimeOffset.UtcNow:yyyy-MM-dd HH:mm:ss}");
        sb.AppendLine($"Operating Mode: {mode}");
        sb.AppendLine($"Native Engine: {engineMessage}");
        sb.AppendLine();
        sb.AppendLine("=== DETECTED STORAGE DEVICES ===");
        if (devices.Count == 0)
        {
            sb.AppendLine("No physical storage devices were detected.");
        }
        else
        {
            foreach (var d in devices)
            {
                sb.AppendLine($"- {d.DevicePath} | {d.DisplayName} | {d.BusType} | {d.MediaType} | " +
                              $"{SafetyPolicyService.FormatBytes(d.TotalCapacityBytes)} | " +
                              $"FW: {(string.IsNullOrWhiteSpace(d.FirmwareRevision) ? "Unavailable" : d.FirmwareRevision)} | " +
                              $"S/N: {d.GetSerialDisplay(maskSerials)}");
            }
        }
        sb.AppendLine();
        sb.AppendLine("=== OPERATION HISTORY ===");
        foreach (var h in history)
        {
            sb.AppendLine($"[{h.TimestampUtc:yyyy-MM-dd HH:mm:ss}] {h.OperationType} | {h.Outcome} | " +
                          $"{(h.WasReadOnly ? "Read-Only" : "Write")} | {h.TargetDevicePath} | {h.Summary}");
        }
        return sb.ToString();
    }

    public static string BuildCsvHistory(IReadOnlyList<DiagnosticHistoryRecord> history)
    {
        var sb = new StringBuilder();
        sb.AppendLine("TimestampUtc,OperationType,TargetDevicePath,Outcome,WasReadOnly,Summary");
        foreach (var h in history)
        {
            sb.AppendLine(string.Join(",",
                CsvEscape(h.TimestampUtc.ToString("u", CultureInfo.InvariantCulture)),
                CsvEscape(h.OperationType),
                CsvEscape(h.TargetDevicePath),
                CsvEscape(h.Outcome),
                h.WasReadOnly ? "true" : "false",
                CsvEscape(h.Summary)));
        }
        return sb.ToString();
    }

    public static byte[] BuildSimplePdf(string title, IReadOnlyList<string> lines)
    {
        // Clean, valid single/multi-page PDF 1.4 using Helvetica base14 font.
        const int linesPerPage = 46;
        var pages = new List<List<string>>();
        var allLines = new List<string> { title, $"Generated (UTC): {DateTimeOffset.UtcNow:yyyy-MM-dd HH:mm:ss}", "" };
        allLines.AddRange(lines.Select(TruncateAscii));

        for (int i = 0; i < allLines.Count; i += linesPerPage)
            pages.Add(allLines.Skip(i).Take(linesPerPage).ToList());

        if (pages.Count == 0) pages.Add([title]);

        var objects = new List<string>();
        // 1: Catalog, 2: Pages, 3: Font
        objects.Add("<< /Type /Catalog /Pages 2 0 R >>");
        var pageRefs = string.Join(" ", Enumerable.Range(0, pages.Count).Select(i => $"{4 + i * 2} 0 R"));
        objects.Add($"<< /Type /Pages /Kids [ {pageRefs} ] /Count {pages.Count} >>");
        objects.Add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");

        for (int p = 0; p < pages.Count; p++)
        {
            int contentObjNum = 5 + p * 2;
            objects.Add($"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents {contentObjNum} 0 R >>");

            var streamSb = new StringBuilder();
            streamSb.AppendLine("BT");
            streamSb.AppendLine("/F1 9 Tf");
            streamSb.AppendLine("42 752 Td");
            streamSb.AppendLine("14 TL");
            foreach (var line in pages[p])
            {
                streamSb.Append('(').Append(PdfEscape(line)).AppendLine(") Tj T*");
            }
            streamSb.AppendLine("ET");
            var streamText = streamSb.ToString();
            var streamLen = Encoding.ASCII.GetByteCount(streamText);
            objects.Add($"<< /Length {streamLen} >>\nstream\n{streamText}endstream");
        }

        using var ms = new MemoryStream();
        void WriteAscii(string s) => ms.Write(Encoding.ASCII.GetBytes(s));

        WriteAscii("%PDF-1.4\n");
        var offsets = new List<long> { 0 };
        for (int i = 0; i < objects.Count; i++)
        {
            offsets.Add(ms.Position);
            WriteAscii($"{i + 1} 0 obj\n{objects[i]}\nendobj\n");
        }
        long xrefPos = ms.Position;
        WriteAscii($"xref\n0 {objects.Count + 1}\n");
        WriteAscii("0000000000 65535 f \n");
        for (int i = 1; i <= objects.Count; i++)
            WriteAscii($"{offsets[i]:D10} 00000 n \n");

        WriteAscii($"trailer\n<< /Size {objects.Count + 1} /Root 1 0 R >>\nstartxref\n{xrefPos}\n%%EOF\n");
        return ms.ToArray();
    }

    private static string CsvEscape(string value)
    {
        if (value.Contains('"') || value.Contains(',') || value.Contains('\n') || value.Contains('\r'))
            return $"\"{value.Replace("\"", "\"\"")}\"";
        return value;
    }

    private static string PdfEscape(string s) =>
        s.Replace("\\", "\\\\").Replace("(", "\\(").Replace(")", "\\)");

    private static string TruncateAscii(string s)
    {
        var clean = new string(s.Select(c => c >= 32 && c <= 126 ? c : ' ').ToArray());
        return clean.Length > 98 ? clean[..98] : clean;
    }
}
