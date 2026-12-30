#ifdef _WIN32

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <winioctl.h>

#include "drivemedic_native.h"

#include <algorithm>
#include <cstddef>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

namespace drivemedic::native {

void set_last_error(const std::string& message);
void copy_cstr(char* dest, size_t dest_size, const std::string& src);

namespace {

struct UniqueHandle {
    HANDLE value = INVALID_HANDLE_VALUE;
    explicit UniqueHandle(HANDLE h = INVALID_HANDLE_VALUE) : value(h) {}
    ~UniqueHandle() {
        if (value != INVALID_HANDLE_VALUE && value != nullptr) {
            CloseHandle(value);
        }
    }
    UniqueHandle(const UniqueHandle&) = delete;
    UniqueHandle& operator=(const UniqueHandle&) = delete;
    bool valid() const { return value != INVALID_HANDLE_VALUE && value != nullptr; }
};

std::string format_guid(const GUID& g) {
    char buf[40]{};
    std::snprintf(
        buf, sizeof(buf),
        "%08lX-%04X-%04X-%02X%02X-%02X%02X%02X%02X%02X%02X",
        static_cast<unsigned long>(g.Data1),
        static_cast<unsigned int>(g.Data2),
        static_cast<unsigned int>(g.Data3),
        static_cast<unsigned int>(g.Data4[0]), static_cast<unsigned int>(g.Data4[1]),
        static_cast<unsigned int>(g.Data4[2]), static_cast<unsigned int>(g.Data4[3]),
        static_cast<unsigned int>(g.Data4[4]), static_cast<unsigned int>(g.Data4[5]),
        static_cast<unsigned int>(g.Data4[6]), static_cast<unsigned int>(g.Data4[7]));
    return std::string(buf);
}

std::string wide_to_utf8(const wchar_t* src, size_t max_chars) {
    if (!src || max_chars == 0) return {};
    size_t len = 0;
    while (len < max_chars && src[len] != L'\0') ++len;
    if (len == 0) return {};
    const int needed = WideCharToMultiByte(CP_UTF8, 0, src, static_cast<int>(len), nullptr, 0, nullptr, nullptr);
    if (needed <= 0) return {};
    std::string out(static_cast<size_t>(needed), '\0');
    WideCharToMultiByte(CP_UTF8, 0, src, static_cast<int>(len), out.data(), needed, nullptr, nullptr);
    return out;
}

DmStatus map_io_error(DWORD err) {
    switch (err) {
        case ERROR_ACCESS_DENIED:        return DM_STATUS_ERR_ACCESS_DENIED;
        case ERROR_FILE_NOT_FOUND:
        case ERROR_PATH_NOT_FOUND:       return DM_STATUS_ERR_NOT_FOUND;
        case ERROR_DEVICE_NOT_CONNECTED:
        case ERROR_NO_SUCH_DEVICE:       return DM_STATUS_ERR_DEVICE_REMOVED;
        case ERROR_NOT_SUPPORTED:
        case ERROR_INVALID_FUNCTION:     return DM_STATUS_ERR_NOT_SUPPORTED;
        default:                         return DM_STATUS_ERR_IO_FAILURE;
    }
}

} // namespace

DmStatus platform_get_disk_layout(
    uint32_t device_number,
    DmPartitionInfo* out_partitions,
    uint32_t capacity,
    uint32_t* out_count,
    uint32_t* out_partition_style
) {
    *out_count = 0;
    if (out_partition_style) *out_partition_style = static_cast<uint32_t>(DM_PART_STYLE_RAW);

    const std::wstring path = L"\\\\.\\PhysicalDrive" + std::to_wstring(device_number);
    UniqueHandle handle(CreateFileW(
        path.c_str(),
        0,
        FILE_SHARE_READ | FILE_SHARE_WRITE,
        nullptr,
        OPEN_EXISTING,
        0,
        nullptr
    ));

    if (!handle.valid()) {
        const DWORD err = GetLastError();
        set_last_error("Unable to open PhysicalDrive" + std::to_string(device_number) +
                       " for partition layout query (Win32 error " + std::to_string(err) + ").");
        return map_io_error(err);
    }

    const uint32_t buf_bytes = static_cast<uint32_t>(
        sizeof(DRIVE_LAYOUT_INFORMATION_EX) + sizeof(PARTITION_INFORMATION_EX) * 128);
    std::vector<uint8_t> buffer(buf_bytes, 0);
    DWORD returned = 0;

    if (!DeviceIoControl(
            handle.value,
            IOCTL_DISK_GET_DRIVE_LAYOUT_EX,
            nullptr,
            0,
            buffer.data(),
            buf_bytes,
            &returned,
            nullptr)) {
        const DWORD err = GetLastError();
        set_last_error("IOCTL_DISK_GET_DRIVE_LAYOUT_EX failed (Win32 error " + std::to_string(err) + ").");
        return map_io_error(err);
    }

    if (returned < sizeof(DRIVE_LAYOUT_INFORMATION_EX)) {
        set_last_error("Returned drive layout buffer was smaller than expected.");
        return DM_STATUS_ERR_IO_FAILURE;
    }

    const auto* layout = reinterpret_cast<const DRIVE_LAYOUT_INFORMATION_EX*>(buffer.data());
    uint32_t style = static_cast<uint32_t>(DM_PART_STYLE_RAW);
    if (layout->PartitionStyle == PARTITION_STYLE_MBR) style = static_cast<uint32_t>(DM_PART_STYLE_MBR);
    else if (layout->PartitionStyle == PARTITION_STYLE_GPT) style = static_cast<uint32_t>(DM_PART_STYLE_GPT);
    if (out_partition_style) *out_partition_style = style;

    uint32_t written = 0;
    const size_t entries_offset = offsetof(DRIVE_LAYOUT_INFORMATION_EX, PartitionEntry);
    const size_t max_entries_in_buf = returned > entries_offset
        ? (static_cast<size_t>(returned) - entries_offset) / sizeof(PARTITION_INFORMATION_EX)
        : 0;
    const size_t total_entries = std::min<size_t>(static_cast<size_t>(layout->PartitionCount), max_entries_in_buf);
    for (size_t i = 0; i < total_entries && written < capacity; ++i) {
        const PARTITION_INFORMATION_EX& p = layout->PartitionEntry[i];
        if (p.PartitionLength.QuadPart <= 0) continue;

        DmPartitionInfo info{};
        info.struct_size = static_cast<uint32_t>(sizeof(DmPartitionInfo));
        info.partition_number = p.PartitionNumber;
        info.starting_offset_bytes = static_cast<uint64_t>(p.StartingOffset.QuadPart);
        info.length_bytes = static_cast<uint64_t>(p.PartitionLength.QuadPart);

        if (p.PartitionStyle == PARTITION_STYLE_MBR) {
            info.partition_style = static_cast<uint32_t>(DM_PART_STYLE_MBR);
            info.mbr_partition_type = p.Mbr.PartitionType;
            info.is_bootable = p.Mbr.BootIndicator ? 1u : 0u;
            info.is_recognized = p.Mbr.RecognizedPartition ? 1u : 0u;
        } else if (p.PartitionStyle == PARTITION_STYLE_GPT) {
            info.partition_style = static_cast<uint32_t>(DM_PART_STYLE_GPT);
            info.is_recognized = 1u;
            copy_cstr(info.gpt_type_guid, sizeof(info.gpt_type_guid), format_guid(p.Gpt.PartitionType));
            copy_cstr(info.gpt_name, sizeof(info.gpt_name), wide_to_utf8(p.Gpt.Name, 36));
        } else {
            info.partition_style = static_cast<uint32_t>(DM_PART_STYLE_RAW);
        }

        out_partitions[written++] = info;
    }

    *out_count = written;
    return DM_STATUS_OK;
}

DmStatus platform_read_sectors_readonly(
    uint32_t device_number,
    uint64_t byte_offset,
    uint32_t byte_count,
    uint8_t* out_buffer,
    uint32_t* out_bytes_read
) {
    *out_bytes_read = 0;

    if (byte_count == 0) {
        return DM_STATUS_OK;
    }

    /* Cap single read request at 16 MiB to keep memory bounded */
    constexpr uint32_t kMaxSingleRead = 16u * 1024u * 1024u;
    if (byte_count > kMaxSingleRead) {
        set_last_error("Single read request exceeds 16 MiB safety cap.");
        return DM_STATUS_ERR_INVALID_ARG;
    }

    const std::wstring path = L"\\\\.\\PhysicalDrive" + std::to_wstring(device_number);
    UniqueHandle handle(CreateFileW(
        path.c_str(),
        GENERIC_READ,
        FILE_SHARE_READ | FILE_SHARE_WRITE,
        nullptr,
        OPEN_EXISTING,
        FILE_FLAG_SEQUENTIAL_SCAN,
        nullptr
    ));

    if (!handle.valid()) {
        const DWORD err = GetLastError();
        set_last_error("Unable to open PhysicalDrive" + std::to_string(device_number) +
                       " read-only (Win32 error " + std::to_string(err) + "). Elevation required.");
        return map_io_error(err);
    }

    LARGE_INTEGER offset{};
    offset.QuadPart = static_cast<LONGLONG>(byte_offset);
    if (!SetFilePointerEx(handle.value, offset, nullptr, FILE_BEGIN)) {
        const DWORD err = GetLastError();
        set_last_error("SetFilePointerEx failed (Win32 error " + std::to_string(err) + ").");
        return map_io_error(err);
    }

    DWORD bytes_read = 0;
    if (!ReadFile(handle.value, out_buffer, byte_count, &bytes_read, nullptr)) {
        const DWORD err = GetLastError();
        set_last_error("ReadFile failed at offset " + std::to_string(byte_offset) +
                       " (Win32 error " + std::to_string(err) + ").");
        return map_io_error(err);
    }

    *out_bytes_read = static_cast<uint32_t>(bytes_read);
    return DM_STATUS_OK;
}

} // namespace drivemedic::native

#endif // _WIN32
