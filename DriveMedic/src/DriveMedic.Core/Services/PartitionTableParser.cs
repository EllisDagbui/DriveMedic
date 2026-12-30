using DriveMedic.Core.Models;

namespace DriveMedic.Core.Services;

/// <summary>
/// Pure binary parser for MBR (sector 0) and GPT (LBA 1) partition tables.
/// Used on real read-only sectors on Windows and unit-tested with deterministic buffers.
/// </summary>
public static class PartitionTableParser
{
    public static DiskLayoutInfo ParseBootSectors(uint deviceNumber, ulong totalDiskBytes, ReadOnlySpan<byte> lba0, ReadOnlySpan<byte> lba1)
    {
        var partitions = new List<DiskPartitionInfo>();
        var warnings = new List<string>();

        if (lba0.Length < 512)
        {
            warnings.Add("Sector 0 buffer is shorter than 512 bytes.");
            return new DiskLayoutInfo { DeviceNumber = deviceNumber, TotalCapacityBytes = totalDiskBytes, Warnings = warnings };
        }

        bool validBootSig = lba0[510] == 0x55 && lba0[511] == 0xAA;
        bool isGptHeader = lba1.Length >= 92 &&
                           lba1[0] == (byte)'E' && lba1[1] == (byte)'F' && lba1[2] == (byte)'I' && lba1[3] == (byte)' ' &&
                           lba1[4] == (byte)'P' && lba1[5] == (byte)'A' && lba1[6] == (byte)'R' && lba1[7] == (byte)'T';

        if (isGptHeader)
        {
            return new DiskLayoutInfo
            {
                DeviceNumber = deviceNumber,
                Style = PartitionStyleKind.Gpt,
                TotalCapacityBytes = totalDiskBytes,
                Partitions = partitions,
                Warnings = warnings
            };
        }

        if (!validBootSig)
        {
            warnings.Add("No standard 0x55AA MBR signature or EFI PART GPT header found.");
            return new DiskLayoutInfo
            {
                DeviceNumber = deviceNumber,
                Style = PartitionStyleKind.Raw,
                TotalCapacityBytes = totalDiskBytes,
                Warnings = warnings
            };
        }

        uint partNum = 1;
        for (int i = 0; i < 4; i++)
        {
            int entryOffset = 446 + i * 16;
            byte status = lba0[entryOffset];
            byte type = lba0[entryOffset + 4];
            if (type == 0) continue;

            uint firstLba = BitConverter.ToUInt32(lba0.Slice(entryOffset + 8, 4));
            uint sectorCount = BitConverter.ToUInt32(lba0.Slice(entryOffset + 12, 4));
            if (sectorCount == 0) continue;

            partitions.Add(new DiskPartitionInfo
            {
                PartitionNumber = partNum++,
                Style = PartitionStyleKind.Mbr,
                MbrType = type,
                IsBootable = status == 0x80,
                IsRecognized = true,
                StartingOffsetBytes = (ulong)firstLba * 512UL,
                LengthBytes = (ulong)sectorCount * 512UL,
                Label = DescribeMbrType(type)
            });
        }

        return new DiskLayoutInfo
        {
            DeviceNumber = deviceNumber,
            Style = PartitionStyleKind.Mbr,
            TotalCapacityBytes = totalDiskBytes,
            Partitions = FillUnallocatedGaps(partitions, totalDiskBytes),
            Warnings = warnings
        };
    }

    public static IReadOnlyList<DiskPartitionInfo> FillUnallocatedGaps(IReadOnlyList<DiskPartitionInfo> existing, ulong totalCapacityBytes)
    {
        if (totalCapacityBytes == 0) return existing;

        var ordered = existing.Where(p => !p.IsUnallocated && p.LengthBytes > 0)
            .OrderBy(p => p.StartingOffsetBytes)
            .ToList();

        var result = new List<DiskPartitionInfo>();
        ulong cursor = 1024UL * 1024UL; // Skip first 1 MiB alignment gap
        const ulong minGapBytes = 4UL * 1024 * 1024;

        foreach (var p in ordered)
        {
            if (p.StartingOffsetBytes > cursor && p.StartingOffsetBytes - cursor >= minGapBytes)
            {
                result.Add(new DiskPartitionInfo
                {
                    StartingOffsetBytes = cursor,
                    LengthBytes = p.StartingOffsetBytes - cursor,
                    Label = "Unallocated Space",
                    FileSystem = "Unallocated",
                    IsUnallocated = true
                });
            }
            result.Add(p);
            ulong end = p.StartingOffsetBytes + p.LengthBytes;
            if (end > cursor) cursor = end;
        }

        if (totalCapacityBytes > cursor && totalCapacityBytes - cursor >= minGapBytes)
        {
            result.Add(new DiskPartitionInfo
            {
                StartingOffsetBytes = cursor,
                LengthBytes = totalCapacityBytes - cursor,
                Label = "Unallocated Space",
                FileSystem = "Unallocated",
                IsUnallocated = true
            });
        }

        return result;
    }

    public static string DescribeMbrType(byte type) => type switch
    {
        0x01 => "FAT12",
        0x04 or 0x06 or 0x0E => "FAT16",
        0x05 or 0x0F => "Extended",
        0x07 => "NTFS / exFAT",
        0x0B or 0x0C => "FAT32",
        0x27 => "Windows Recovery",
        0x82 => "Linux Swap",
        0x83 => "Linux Filesystem",
        0xEE => "GPT Protective",
        0xEF => "EFI System",
        _ => $"Type 0x{type:X2}"
    };

    public static string DescribeGptTypeGuid(string guid) => guid.ToUpperInvariant() switch
    {
        "C12A7328-F81F-11D2-BA4B-00A0C93EC93B" => "EFI System Partition",
        "E3C9E316-0B5C-4DB8-817D-F92DF00215AE" => "Microsoft Reserved (MSR)",
        "EBD0A0A2-B9E5-4433-87C0-68B6B72699C7" => "Basic Data Partition",
        "DE94BBA4-06D1-4D40-A16A-BFD50179D6AC" => "Windows Recovery",
        "0FC63DAF-8483-4772-8E79-3D69D8477DE4" => "Linux Filesystem",
        _ => string.IsNullOrWhiteSpace(guid) ? "Partition" : guid
    };
}
