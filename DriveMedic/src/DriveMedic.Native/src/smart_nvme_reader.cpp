#ifdef _WIN32

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <winioctl.h>
#include <ntddstor.h>
#include <ntdddisk.h>
#include <nvme.h>

#include "drivemedic_native.h"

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
    bool valid() const { return value != INVALID_HANDLE_VALUE && value != nullptr; }
};

uint64_t read_le_u128_low64(const uint8_t bytes[16]) {
    uint64_t v = 0;
    std::memcpy(&v, bytes, sizeof(uint64_t));
    return v;
}

bool query_nvme_health_log(HANDLE handle, DmHealthInfo& out) {
    /* Query NVMe Health Information Log Page (0x02) via Windows Inbox NVMe IOCTL */
    const uint32_t data_length = 512;
    const uint32_t buffer_size = static_cast<uint32_t>(
        FIELD_OFFSET(STORAGE_PROPERTY_QUERY, AdditionalParameters)
        + sizeof(STORAGE_PROTOCOL_SPECIFIC_DATA)
        + data_length);

    std::vector<uint8_t> buffer(buffer_size, 0);
    auto* query = reinterpret_cast<STORAGE_PROPERTY_QUERY*>(buffer.data());
    auto* protocol_data = reinterpret_cast<STORAGE_PROTOCOL_SPECIFIC_DATA*>(query->AdditionalParameters);

    query->PropertyId = StorageDeviceProtocolSpecificProperty;
    query->QueryType = PropertyStandardQuery;

    protocol_data->ProtocolType = ProtocolTypeNvme;
    protocol_data->DataType = NVMeDataTypeLogPage;
    protocol_data->ProtocolDataRequestValue = NVME_LOG_PAGE_HEALTH_INFO;
    protocol_data->ProtocolDataRequestSubValue = 0;
    protocol_data->ProtocolDataOffset = sizeof(STORAGE_PROTOCOL_SPECIFIC_DATA);
    protocol_data->ProtocolDataLength = data_length;

    DWORD returned = 0;
    if (!DeviceIoControl(
            handle,
            IOCTL_STORAGE_QUERY_PROPERTY,
            buffer.data(),
            buffer_size,
            buffer.data(),
            buffer_size,
            &returned,
            nullptr)) {
        out.win32_last_error = GetLastError();
        return false;
    }

    if (returned < sizeof(STORAGE_PROTOCOL_DATA_DESCRIPTOR)) {
        return false;
    }

    auto* desc = reinterpret_cast<STORAGE_PROTOCOL_DATA_DESCRIPTOR*>(buffer.data());
    const uint32_t data_offset = desc->ProtocolSpecificData.ProtocolDataOffset;
    const uint32_t data_len = desc->ProtocolSpecificData.ProtocolDataLength;
    const uint8_t* raw_base = reinterpret_cast<const uint8_t*>(&desc->ProtocolSpecificData);
    const uint8_t* buf_end = buffer.data() + returned;

    if (data_len < sizeof(NVME_HEALTH_INFO_LOG) ||
        raw_base + data_offset + sizeof(NVME_HEALTH_INFO_LOG) > buf_end) {
        return false;
    }

    const auto* health = reinterpret_cast<const NVME_HEALTH_INFO_LOG*>(raw_base + data_offset);

    out.smart_supported = 1u;
    copy_cstr(out.diagnostic_source, sizeof(out.diagnostic_source), "NVMe Log Page 0x02 (Read-Only)");

    /* Critical Warning */
    out.critical_warning_flags = health->CriticalWarning.AsUchar;
    out.available_fields_mask |= DM_HEALTH_HAS_CRITICAL_WARNING;

    /* Temperature is stored in Kelvin as little-endian uint16 */
    const uint16_t temp_kelvin = static_cast<uint16_t>(health->Temperature[0])
                               | (static_cast<uint16_t>(health->Temperature[1]) << 8);
    if (temp_kelvin > 0) {
        out.temperature_celsius = static_cast<int32_t>(temp_kelvin) - 273;
        out.available_fields_mask |= DM_HEALTH_HAS_TEMPERATURE;
    }

    out.available_spare_pct = health->AvailableSpare;
    out.available_fields_mask |= DM_HEALTH_HAS_AVAILABLE_SPARE;

    out.spare_threshold_pct = health->AvailableSpareThreshold;
    out.available_fields_mask |= DM_HEALTH_HAS_SPARE_THRESHOLD;

    out.percentage_used = health->PercentageUsed;
    out.available_fields_mask |= DM_HEALTH_HAS_PERCENTAGE_USED;

    out.host_reads_512k_units = read_le_u128_low64(health->DataUnitRead);
    out.available_fields_mask |= DM_HEALTH_HAS_HOST_READ_UNITS;

    out.host_writes_512k_units = read_le_u128_low64(health->DataUnitWritten);
    out.available_fields_mask |= DM_HEALTH_HAS_HOST_WRITE_UNITS;

    out.power_cycle_count = read_le_u128_low64(health->PowerCycle);
    out.available_fields_mask |= DM_HEALTH_HAS_POWER_CYCLES;

    out.power_on_hours = read_le_u128_low64(health->PowerOnHours);
    out.available_fields_mask |= DM_HEALTH_HAS_POWER_ON_HOURS;

    out.media_integrity_errors = read_le_u128_low64(health->MediaErrors);
    out.available_fields_mask |= DM_HEALTH_HAS_MEDIA_ERRORS;

    return true;
}

bool query_smart_predict_failure(HANDLE handle, DmHealthInfo& out) {
    STORAGE_PREDICT_FAILURE pred{};
    DWORD returned = 0;
    if (!DeviceIoControl(
            handle,
            IOCTL_STORAGE_PREDICT_FAILURE,
            nullptr,
            0,
            &pred,
            sizeof(pred),
            &returned,
            nullptr)) {
        out.win32_last_error = GetLastError();
        return false;
    }

    out.smart_supported = 1u;
    out.smart_predict_failure = pred.PredictFailure ? 1u : 0u;
    out.available_fields_mask |= DM_HEALTH_HAS_SMART_PREDICTION;
    if (std::strcmp(out.diagnostic_source, "Unavailable") == 0) {
        copy_cstr(out.diagnostic_source, sizeof(out.diagnostic_source), "IOCTL_STORAGE_PREDICT_FAILURE");
    }
    return true;
}

bool query_ata_smart_attributes(HANDLE handle, DmHealthInfo& out) {
    /* Query ATA SMART 512-byte attribute sector via SMART_RCV_DRIVE_DATA */
    constexpr uint32_t kSmartDataBytes = 512u;
    constexpr uint32_t kInSize = static_cast<uint32_t>(sizeof(SENDCMDINPARAMS));
    constexpr uint32_t kOutSize = static_cast<uint32_t>(sizeof(SENDCMDOUTPARAMS) - 1 + kSmartDataBytes);

    std::vector<uint8_t> in_buf(kInSize, 0);
    std::vector<uint8_t> out_buf(kOutSize, 0);

    auto* cmd = reinterpret_cast<SENDCMDINPARAMS*>(in_buf.data());
    cmd->cBufferSize = kSmartDataBytes;
    cmd->irDriveRegs.bFeaturesReg = READ_ATTRIBUTES;
    cmd->irDriveRegs.bSectorCountReg = 1;
    cmd->irDriveRegs.bSectorNumberReg = 1;
    cmd->irDriveRegs.bCylLowReg = SMART_CYL_LOW;
    cmd->irDriveRegs.bCylHighReg = SMART_CYL_HI;
    cmd->irDriveRegs.bDriveHeadReg = 0xA0;
    cmd->irDriveRegs.bCommandReg = SMART_CMD;
    cmd->bDriveNumber = static_cast<BYTE>(out.device_number & 0xFFu);

    DWORD returned = 0;
    if (!DeviceIoControl(
            handle,
            SMART_RCV_DRIVE_DATA,
            in_buf.data(),
            kInSize,
            out_buf.data(),
            kOutSize,
            &returned,
            nullptr)) {
        out.win32_last_error = GetLastError();
        return false;
    }

    if (returned < sizeof(SENDCMDOUTPARAMS) - 1 + 362) {
        return false;
    }

    const auto* resp = reinterpret_cast<const SENDCMDOUTPARAMS*>(out_buf.data());
    const uint8_t* smart_sector = resp->bBuffer;
    bool parsed_any = false;

    /* Standard ATA SMART table starts at offset 2, with 30 entries of 12 bytes each */
    for (size_t i = 0; i < 30; ++i) {
        const uint8_t* entry = smart_sector + 2 + i * 12;
        const uint8_t id = entry[0];
        if (id == 0) continue;

        uint64_t raw = 0;
        for (size_t b = 0; b < 6; ++b) {
            raw |= (static_cast<uint64_t>(entry[5 + b]) << (b * 8));
        }

        if (id == 0x09) { /* Power-On Hours */
            out.power_on_hours = raw;
            out.available_fields_mask |= DM_HEALTH_HAS_POWER_ON_HOURS;
            parsed_any = true;
        } else if (id == 0x0C) { /* Power Cycle Count */
            out.power_cycle_count = raw;
            out.available_fields_mask |= DM_HEALTH_HAS_POWER_CYCLES;
            parsed_any = true;
        } else if (id == 0xC2 || id == 0xBE) { /* Temperature / Airflow Temperature Celsius */
            const int32_t temp_c = static_cast<int32_t>(entry[5]);
            if (temp_c > 0 && temp_c < 120) {
                out.temperature_celsius = temp_c;
                out.available_fields_mask |= DM_HEALTH_HAS_TEMPERATURE;
                parsed_any = true;
            }
        } else if (id == 0xE7 && (out.available_fields_mask & DM_HEALTH_HAS_PERCENTAGE_USED) == 0) {
            /* SSD Life Left (0-100 remaining) -> Percentage Used = 100 - life_left */
            const uint32_t life_left = entry[3];
            if (life_left <= 100) {
                out.percentage_used = 100u - life_left;
                out.available_fields_mask |= DM_HEALTH_HAS_PERCENTAGE_USED;
                parsed_any = true;
            }
        }
    }

    if (parsed_any) {
        out.smart_supported = 1u;
        copy_cstr(out.diagnostic_source, sizeof(out.diagnostic_source), "ATA SMART (SMART_RCV_DRIVE_DATA)");
    }
    return parsed_any;
}

} // namespace

DmStatus platform_get_health_diagnostics(uint32_t device_number, DmHealthInfo* out_health) {
    out_health->device_number = device_number;
    const std::wstring path = L"\\\\.\\PhysicalDrive" + std::to_wstring(device_number);

    UniqueHandle handle(CreateFileW(
        path.c_str(),
        GENERIC_READ,
        FILE_SHARE_READ | FILE_SHARE_WRITE,
        nullptr,
        OPEN_EXISTING,
        0,
        nullptr
    ));

    if (!handle.valid()) {
        const DWORD err = GetLastError();
        out_health->win32_last_error = err;
        set_last_error("Unable to open physical drive read-only for health diagnostics (Win32 error "
                       + std::to_string(err) + "). Elevation required.");
        return (err == ERROR_ACCESS_DENIED) ? DM_STATUS_ERR_ACCESS_DENIED : DM_STATUS_ERR_NOT_FOUND;
    }

    /* Check bus type to flag USB bridges explicitly rather than inventing missing metrics */
    STORAGE_PROPERTY_QUERY bus_query{};
    bus_query.PropertyId = StorageDeviceProperty;
    bus_query.QueryType = PropertyStandardQuery;
    std::vector<uint8_t> desc_buf(1024, 0);
    DWORD ret = 0;
    bool is_usb = false;
    if (DeviceIoControl(handle.value, IOCTL_STORAGE_QUERY_PROPERTY,
                        &bus_query, sizeof(bus_query),
                        desc_buf.data(), static_cast<DWORD>(desc_buf.size()),
                        &ret, nullptr)
        && ret >= sizeof(STORAGE_DEVICE_DESCRIPTOR)) {
        const auto* desc = reinterpret_cast<const STORAGE_DEVICE_DESCRIPTOR*>(desc_buf.data());
        is_usb = (desc->BusType == BusTypeUsb);
    }

    if (query_nvme_health_log(handle.value, *out_health)) {
        return DM_STATUS_OK;
    }

    if (query_ata_smart_attributes(handle.value, *out_health)) {
        const uint32_t saved_err = out_health->win32_last_error;
        if (!query_smart_predict_failure(handle.value, *out_health)) {
            out_health->win32_last_error = saved_err;
        }
        return DM_STATUS_OK;
    }

    if (query_smart_predict_failure(handle.value, *out_health)) {
        if (is_usb && out_health->available_fields_mask == DM_HEALTH_HAS_SMART_PREDICTION) {
            out_health->is_usb_bridge_blocked = 1u;
        }
        return DM_STATUS_OK;
    }

    if (is_usb) {
        out_health->is_usb_bridge_blocked = 1u;
        copy_cstr(out_health->diagnostic_source, sizeof(out_health->diagnostic_source),
                  "Unavailable (USB bridge blocked passthrough)");
        set_last_error("Device is connected through a USB bridge that does not expose ATA/NVMe health passthrough.");
        return DM_STATUS_ERR_NOT_SUPPORTED;
    }

    copy_cstr(out_health->diagnostic_source, sizeof(out_health->diagnostic_source), "Unavailable");
    set_last_error("Device did not return supported NVMe or SMART health information.");
    return DM_STATUS_ERR_NOT_SUPPORTED;
}

} // namespace drivemedic::native

#endif // _WIN32
