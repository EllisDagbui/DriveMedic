#ifndef _WIN32

#include "drivemedic_native.h"
#include <string>

namespace drivemedic::native {

void set_last_error(const std::string& message);
void copy_cstr(char* dest, size_t dest_size, const std::string& src);

DmStatus platform_enumerate_devices(DmDeviceInfo* /*out_devices*/, uint32_t /*capacity*/, uint32_t* out_count) {
    /* Honest non-Windows behavior: never fabricate Windows physical drives on Linux */
    *out_count = 0;
    set_last_error("Win32 physical drive enumeration is only available on Windows 10/11 x64.");
    return DM_STATUS_ERR_PLATFORM;
}

DmStatus platform_get_device_details(uint32_t /*device_number*/, DmDeviceInfo* /*out_info*/) {
    set_last_error("Win32 DeviceIoControl storage queries are only available on Windows 10/11 x64.");
    return DM_STATUS_ERR_PLATFORM;
}

DmStatus platform_get_health_diagnostics(uint32_t /*device_number*/, DmHealthInfo* out_health) {
    copy_cstr(out_health->diagnostic_source, sizeof(out_health->diagnostic_source),
              "Unavailable (Non-Windows host)");
    set_last_error("ATA SMART / NVMe Log Page 0x02 queries require Windows 10/11 x64 user-mode APIs.");
    return DM_STATUS_ERR_PLATFORM;
}

DmStatus platform_get_disk_layout(
    uint32_t /*device_number*/,
    DmPartitionInfo* /*out_partitions*/,
    uint32_t /*capacity*/,
    uint32_t* out_count,
    uint32_t* out_partition_style
) {
    *out_count = 0;
    if (out_partition_style) *out_partition_style = static_cast<uint32_t>(DM_PART_STYLE_RAW);
    set_last_error("Win32 IOCTL_DISK_GET_DRIVE_LAYOUT_EX is only available on Windows 10/11 x64.");
    return DM_STATUS_ERR_PLATFORM;
}

DmStatus platform_read_sectors_readonly(
    uint32_t /*device_number*/,
    uint64_t /*byte_offset*/,
    uint32_t /*byte_count*/,
    uint8_t* /*out_buffer*/,
    uint32_t* out_bytes_read
) {
    *out_bytes_read = 0;
    set_last_error("Win32 PhysicalDrive read-only sector I/O is only available on Windows 10/11 x64.");
    return DM_STATUS_ERR_PLATFORM;
}

} // namespace drivemedic::native

#endif // !_WIN32
