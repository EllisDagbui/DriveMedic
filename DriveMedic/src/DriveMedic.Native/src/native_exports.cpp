#include "drivemedic_native.h"

#include <cstring>
#include <string>

namespace drivemedic::native {

thread_local std::string g_last_error;

void set_last_error(const std::string& message) {
    g_last_error = message;
}

void copy_cstr(char* dest, size_t dest_size, const std::string& src) {
    if (!dest || dest_size == 0) {
        return;
    }
    const size_t n = (src.size() < dest_size - 1) ? src.size() : (dest_size - 1);
    std::memcpy(dest, src.data(), n);
    dest[n] = '\0';
}

/* Platform-specific implementations (win32_storage_enumerator.cpp / smart_nvme_reader.cpp / win32_partition_and_io.cpp / linux_test_stub.cpp) */
DmStatus platform_enumerate_devices(DmDeviceInfo* out_devices, uint32_t capacity, uint32_t* out_count);
DmStatus platform_get_device_details(uint32_t device_number, DmDeviceInfo* out_info);
DmStatus platform_get_health_diagnostics(uint32_t device_number, DmHealthInfo* out_health);
DmStatus platform_get_disk_layout(uint32_t device_number, DmPartitionInfo* out_partitions, uint32_t capacity, uint32_t* out_count, uint32_t* out_partition_style);
DmStatus platform_read_sectors_readonly(uint32_t device_number, uint64_t byte_offset, uint32_t byte_count, uint8_t* out_buffer, uint32_t* out_bytes_read);

} // namespace drivemedic::native

extern "C" {

DM_API DmStatus DM_CALL dm_get_abi_info(DmAbiInfo* out_info) {
    if (!out_info) {
        drivemedic::native::set_last_error("out_info pointer must not be null.");
        return DM_STATUS_ERR_INVALID_ARG;
    }
    std::memset(out_info, 0, sizeof(DmAbiInfo));
    out_info->struct_size = static_cast<uint32_t>(sizeof(DmAbiInfo));
    out_info->abi_major = DM_ABI_VERSION_MAJOR;
    out_info->abi_minor = DM_ABI_VERSION_MINOR;
#ifdef _WIN32
    out_info->platform_is_windows = 1u;
#else
    out_info->platform_is_windows = 0u;
#endif
    out_info->device_info_struct_size = static_cast<uint32_t>(sizeof(DmDeviceInfo));
    out_info->health_info_struct_size = static_cast<uint32_t>(sizeof(DmHealthInfo));
    return DM_STATUS_OK;
}

DM_API DmStatus DM_CALL dm_enumerate_devices(
    DmDeviceInfo* out_devices,
    uint32_t capacity,
    uint32_t* out_count
) {
    if (!out_count) {
        drivemedic::native::set_last_error("out_count pointer must not be null.");
        return DM_STATUS_ERR_INVALID_ARG;
    }
    *out_count = 0;

    if (capacity > 0 && !out_devices) {
        drivemedic::native::set_last_error("out_devices must not be null when capacity > 0.");
        return DM_STATUS_ERR_INVALID_ARG;
    }
    if (capacity > DM_MAX_DEVICES) {
        capacity = DM_MAX_DEVICES;
    }

    return drivemedic::native::platform_enumerate_devices(out_devices, capacity, out_count);
}

DM_API DmStatus DM_CALL dm_get_device_details(
    uint32_t device_number,
    DmDeviceInfo* out_info
) {
    if (!out_info) {
        drivemedic::native::set_last_error("out_info pointer must not be null.");
        return DM_STATUS_ERR_INVALID_ARG;
    }
    if (out_info->struct_size != 0 && out_info->struct_size != sizeof(DmDeviceInfo)) {
        drivemedic::native::set_last_error("DmDeviceInfo struct_size mismatch.");
        return DM_STATUS_ERR_ABI_MISMATCH;
    }
    std::memset(out_info, 0, sizeof(DmDeviceInfo));
    out_info->struct_size = static_cast<uint32_t>(sizeof(DmDeviceInfo));
    return drivemedic::native::platform_get_device_details(device_number, out_info);
}

DM_API DmStatus DM_CALL dm_get_health_diagnostics(
    uint32_t device_number,
    DmHealthInfo* out_health
) {
    if (!out_health) {
        drivemedic::native::set_last_error("out_health pointer must not be null.");
        return DM_STATUS_ERR_INVALID_ARG;
    }
    if (out_health->struct_size != 0 && out_health->struct_size != sizeof(DmHealthInfo)) {
        drivemedic::native::set_last_error("DmHealthInfo struct_size mismatch.");
        return DM_STATUS_ERR_ABI_MISMATCH;
    }
    std::memset(out_health, 0, sizeof(DmHealthInfo));
    out_health->struct_size = static_cast<uint32_t>(sizeof(DmHealthInfo));
    drivemedic::native::copy_cstr(out_health->diagnostic_source, sizeof(out_health->diagnostic_source), "Unavailable");
    return drivemedic::native::platform_get_health_diagnostics(device_number, out_health);
}

DM_API DmStatus DM_CALL dm_get_last_error_message(
    char* out_buffer,
    uint32_t buffer_size
) {
    if (!out_buffer || buffer_size == 0) {
        return DM_STATUS_ERR_INVALID_ARG;
    }
    drivemedic::native::copy_cstr(out_buffer, buffer_size, drivemedic::native::g_last_error);
    return DM_STATUS_OK;
}

DM_API uint32_t DM_CALL dm_get_partition_struct_size(void) {
    return static_cast<uint32_t>(sizeof(DmPartitionInfo));
}

DM_API DmStatus DM_CALL dm_get_disk_layout(
    uint32_t device_number,
    DmPartitionInfo* out_partitions,
    uint32_t capacity,
    uint32_t* out_count,
    uint32_t* out_partition_style
) {
    if (!out_count) {
        drivemedic::native::set_last_error("out_count pointer must not be null.");
        return DM_STATUS_ERR_INVALID_ARG;
    }
    *out_count = 0;
    if (capacity > 0 && !out_partitions) {
        drivemedic::native::set_last_error("out_partitions must not be null when capacity > 0.");
        return DM_STATUS_ERR_INVALID_ARG;
    }
    if (capacity > DM_MAX_PARTITIONS) {
        capacity = DM_MAX_PARTITIONS;
    }
    return drivemedic::native::platform_get_disk_layout(
        device_number, out_partitions, capacity, out_count, out_partition_style);
}

DM_API DmStatus DM_CALL dm_read_sectors_readonly(
    uint32_t device_number,
    uint64_t byte_offset,
    uint32_t byte_count,
    uint8_t* out_buffer,
    uint32_t* out_bytes_read
) {
    if (!out_bytes_read) {
        drivemedic::native::set_last_error("out_bytes_read pointer must not be null.");
        return DM_STATUS_ERR_INVALID_ARG;
    }
    *out_bytes_read = 0;
    if (byte_count > 0 && !out_buffer) {
        drivemedic::native::set_last_error("out_buffer must not be null when byte_count > 0.");
        return DM_STATUS_ERR_INVALID_ARG;
    }
    return drivemedic::native::platform_read_sectors_readonly(
        device_number, byte_offset, byte_count, out_buffer, out_bytes_read);
}

DM_API const char* DM_CALL dm_status_to_string(DmStatus status) {
    switch (status) {
        case DM_STATUS_OK:                   return "OK";
        case DM_STATUS_ERR_INVALID_ARG:      return "Invalid argument";
        case DM_STATUS_ERR_BUFFER_TOO_SMALL: return "Output buffer too small";
        case DM_STATUS_ERR_ACCESS_DENIED:    return "Access denied (administrator privileges required)";
        case DM_STATUS_ERR_NOT_FOUND:        return "Storage device not found";
        case DM_STATUS_ERR_NOT_SUPPORTED:    return "Operation not supported by device or bridge";
        case DM_STATUS_ERR_DEVICE_REMOVED:   return "Storage device was disconnected";
        case DM_STATUS_ERR_IO_FAILURE:       return "Storage I/O failure";
        case DM_STATUS_ERR_PLATFORM:         return "Unsupported operating system platform";
        case DM_STATUS_ERR_OUT_OF_MEMORY:    return "Out of memory";
        case DM_STATUS_ERR_ABI_MISMATCH:     return "Native ABI structure size mismatch";
        default:                             return "Unknown native engine error";
    }
}

} // extern "C"
