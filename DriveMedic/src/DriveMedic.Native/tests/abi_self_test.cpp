#include "drivemedic_native.h"

#include <cassert>
#include <cstdio>
#include <cstring>
#include <iostream>

int main() {
    int passed = 0;
    auto check = [&](const char* name, bool ok) {
        std::cout << (ok ? "[PASS] " : "[FAIL] ") << name << "\n";
        if (!ok) {
            std::exit(1);
        }
        ++passed;
    };

    /* 1. ABI info & struct size handshake */
    DmAbiInfo abi{};
    DmStatus s = dm_get_abi_info(&abi);
    check("dm_get_abi_info returns DM_STATUS_OK", s == DM_STATUS_OK);
    check("ABI major == 1", abi.abi_major == 1u);
    check("ABI minor == 0", abi.abi_minor == 0u);
    check("ABI struct_size matches sizeof(DmAbiInfo)", abi.struct_size == sizeof(DmAbiInfo));
    check("DmDeviceInfo size reported accurately", abi.device_info_struct_size == sizeof(DmDeviceInfo));
    check("DmHealthInfo size reported accurately", abi.health_info_struct_size == sizeof(DmHealthInfo));

    /* 2. Null-argument safety */
    check("dm_get_abi_info(nullptr) rejected", dm_get_abi_info(nullptr) == DM_STATUS_ERR_INVALID_ARG);
    check("dm_enumerate_devices(nullptr, 4, nullptr) rejected",
          dm_enumerate_devices(nullptr, 4, nullptr) == DM_STATUS_ERR_INVALID_ARG);
    uint32_t count = 99;
    check("dm_enumerate_devices(nullptr, 4, &count) rejected & count zeroed",
          dm_enumerate_devices(nullptr, 4, &count) == DM_STATUS_ERR_INVALID_ARG && count == 0);

    /* 3. Struct size mismatch detection */
    DmDeviceInfo bad_dev{};
    bad_dev.struct_size = 123;
    check("dm_get_device_details catches struct_size mismatch",
          dm_get_device_details(0, &bad_dev) == DM_STATUS_ERR_ABI_MISMATCH);

    DmHealthInfo bad_health{};
    bad_health.struct_size = 456;
    check("dm_get_health_diagnostics catches struct_size mismatch",
          dm_get_health_diagnostics(0, &bad_health) == DM_STATUS_ERR_ABI_MISMATCH);

    /* 4. Non-Windows platform honestly reports DM_STATUS_ERR_PLATFORM & zero fake devices */
    DmDeviceInfo devs[4]{};
    count = 99;
    s = dm_enumerate_devices(devs, 4, &count);
    check("Non-Windows enumeration returns ERR_PLATFORM with 0 devices",
          abi.platform_is_windows == 0u ? (s == DM_STATUS_ERR_PLATFORM && count == 0) : true);

    char err_buf[DM_MAX_ERROR_CHARS]{};
    check("dm_get_last_error_message populates diagnostic text",
          dm_get_last_error_message(err_buf, sizeof(err_buf)) == DM_STATUS_OK && std::strlen(err_buf) > 0);

    /* 5. Health diagnostics leaves unavailable bitmask at 0 */
    DmHealthInfo health{};
    s = dm_get_health_diagnostics(0, &health);
    check("Non-Windows health check reports unavailable without inventing fields",
          abi.platform_is_windows == 0u
              ? (s == DM_STATUS_ERR_PLATFORM && health.available_fields_mask == 0u && health.smart_supported == 0u)
              : true);

    /* 6. Partition layout & read-only sector reader ABI checks */
    check("dm_get_partition_struct_size matches sizeof(DmPartitionInfo)",
          dm_get_partition_struct_size() == sizeof(DmPartitionInfo));
    check("dm_get_disk_layout rejects null out_count",
          dm_get_disk_layout(0, nullptr, 0, nullptr, nullptr) == DM_STATUS_ERR_INVALID_ARG);
    DmPartitionInfo parts[4]{};
    uint32_t pcount = 99;
    uint32_t pstyle = 99;
    s = dm_get_disk_layout(0, parts, 4, &pcount, &pstyle);
    check("Non-Windows disk layout returns ERR_PLATFORM with 0 partitions",
          abi.platform_is_windows == 0u ? (s == DM_STATUS_ERR_PLATFORM && pcount == 0) : true);

    check("dm_read_sectors_readonly rejects null out_bytes_read",
          dm_read_sectors_readonly(0, 0, 512, nullptr, nullptr) == DM_STATUS_ERR_INVALID_ARG);
    uint8_t sec[512]{};
    uint32_t bread = 99;
    s = dm_read_sectors_readonly(0, 0, 512, sec, &bread);
    check("Non-Windows sector read returns ERR_PLATFORM with 0 bytes",
          abi.platform_is_windows == 0u ? (s == DM_STATUS_ERR_PLATFORM && bread == 0) : true);

    /* 7. Status string lookup */
    check("dm_status_to_string(OK) == OK", std::strcmp(dm_status_to_string(DM_STATUS_OK), "OK") == 0);
    check("dm_status_to_string(DEVICE_REMOVED) non-empty",
          std::strlen(dm_status_to_string(DM_STATUS_ERR_DEVICE_REMOVED)) > 5);

    std::cout << "\nSTRUCT_SIZES: DmAbiInfo=" << sizeof(DmAbiInfo)
              << " DmDeviceInfo=" << sizeof(DmDeviceInfo)
              << " DmHealthInfo=" << sizeof(DmHealthInfo)
              << " DmPartitionInfo=" << sizeof(DmPartitionInfo) << "\n";
    std::cout << "LAST_ERROR: " << err_buf << "\n";
    std::cout << "TOTAL_PASSED: " << passed << "\n";
    return 0;
}
