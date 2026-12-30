#ifdef _WIN32

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <winioctl.h>
#include <setupapi.h>
#include <ntddstor.h>

#include "drivemedic_native.h"

#include <algorithm>
#include <cctype>
#include <cstring>
#include <string>
#include <vector>

#pragma comment(lib, "setupapi.lib")
#pragma comment(lib, "uuid.lib")

namespace drivemedic::native {

void set_last_error(const std::string& message);
void copy_cstr(char* dest, size_t dest_size, const std::string& src);

namespace {

/* Disk device interface GUID {53F56307-B6BF-11D0-94F2-00A0C91EFB8B}.
 * Kept file-local to avoid C2374 redefinitions between winioctl.h and ntddstor.h
 * when initguid.h is active, and to avoid LNK2001 across SDK versions. */
constexpr GUID kGuidDevInterfaceDisk = {
    0x53f56307L, 0xb6bf, 0x11d0, { 0x94, 0xf2, 0x00, 0xa0, 0xc9, 0x1e, 0xfb, 0x8b }
};

/* RAII wrapper preventing handle leaks across early returns and exceptions */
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

std::string trim_ascii_bounded(const uint8_t* base, DWORD offset, DWORD total_bytes) {
    if (!base || offset == 0 || offset >= total_bytes) return {};
    const char* src = reinterpret_cast<const char*>(base + offset);
    const size_t max_len = static_cast<size_t>(total_bytes - offset);
    const size_t len = ::strnlen(src, max_len);
    std::string s(src, len);
    while (!s.empty() && std::isspace(static_cast<unsigned char>(s.back()))) s.pop_back();
    size_t start = 0;
    while (start < s.size() && std::isspace(static_cast<unsigned char>(s[start]))) ++start;
    return s.substr(start);
}

DmBusType map_bus_type(STORAGE_BUS_TYPE bus) {
    switch (bus) {
        case BusTypeAta:     return DM_BUS_ATA;
        case BusTypeSata:    return DM_BUS_SATA;
        case BusTypeNvme:    return DM_BUS_NVME;
        case BusTypeUsb:     return DM_BUS_USB;
        case BusTypeSd:      return DM_BUS_SD;
        case BusTypeMmc:     return DM_BUS_MMC;
        case BusTypeScsi:
        case BusTypeSas:     return DM_BUS_SCSI;
        case BusTypeVirtual:
        case BusTypeFileBackedVirtual: return DM_BUS_VIRTUAL;
        default:             return DM_BUS_UNKNOWN;
    }
}

DmStatus map_win32_error(DWORD err) {
    switch (err) {
        case ERROR_ACCESS_DENIED:   return DM_STATUS_ERR_ACCESS_DENIED;
        case ERROR_FILE_NOT_FOUND:
        case ERROR_PATH_NOT_FOUND:  return DM_STATUS_ERR_NOT_FOUND;
        case ERROR_DEVICE_NOT_CONNECTED:
        case ERROR_NO_SUCH_DEVICE:  return DM_STATUS_ERR_DEVICE_REMOVED;
        case ERROR_NOT_SUPPORTED:
        case ERROR_INVALID_FUNCTION:return DM_STATUS_ERR_NOT_SUPPORTED;
        default:                    return DM_STATUS_ERR_IO_FAILURE;
    }
}

std::wstring physical_drive_path(uint32_t device_number) {
    return L"\\\\.\\PhysicalDrive" + std::to_wstring(device_number);
}

bool query_storage_descriptor(HANDLE handle, DmDeviceInfo& info) {
    STORAGE_PROPERTY_QUERY query{};
    query.PropertyId = StorageDeviceProperty;
    query.QueryType = PropertyStandardQuery;

    std::vector<uint8_t> buffer(4096, 0);
    DWORD returned = 0;
    if (!DeviceIoControl(
            handle,
            IOCTL_STORAGE_QUERY_PROPERTY,
            &query,
            sizeof(query),
            buffer.data(),
            static_cast<DWORD>(buffer.size()),
            &returned,
            nullptr) || returned < sizeof(STORAGE_DEVICE_DESCRIPTOR)) {
        info.win32_last_error = GetLastError();
        return false;
    }

    auto* desc = reinterpret_cast<STORAGE_DEVICE_DESCRIPTOR*>(buffer.data());
    info.bus_type = map_bus_type(desc->BusType);
    info.is_removable = desc->RemovableMedia ? 1u : 0u;
    info.is_usb_bridge = (desc->BusType == BusTypeUsb) ? 1u : 0u;

    if (desc->VendorIdOffset != 0 && desc->VendorIdOffset < returned) {
        copy_cstr(info.vendor, sizeof(info.vendor),
                  trim_ascii_bounded(buffer.data(), desc->VendorIdOffset, returned));
    }
    if (desc->ProductIdOffset != 0 && desc->ProductIdOffset < returned) {
        copy_cstr(info.model, sizeof(info.model),
                  trim_ascii_bounded(buffer.data(), desc->ProductIdOffset, returned));
    }
    if (desc->ProductRevisionOffset != 0 && desc->ProductRevisionOffset < returned) {
        copy_cstr(info.firmware_revision, sizeof(info.firmware_revision),
                  trim_ascii_bounded(buffer.data(), desc->ProductRevisionOffset, returned));
    }
    if (desc->SerialNumberOffset != 0 && desc->SerialNumberOffset < returned) {
        copy_cstr(info.serial_number, sizeof(info.serial_number),
                  trim_ascii_bounded(buffer.data(), desc->SerialNumberOffset, returned));
    }
    return true;
}

void query_seek_penalty(HANDLE handle, DmDeviceInfo& info) {
    STORAGE_PROPERTY_QUERY query{};
    query.PropertyId = StorageDeviceSeekPenaltyProperty;
    query.QueryType = PropertyStandardQuery;

    DEVICE_SEEK_PENALTY_DESCRIPTOR penalty{};
    DWORD returned = 0;
    if (DeviceIoControl(
            handle,
            IOCTL_STORAGE_QUERY_PROPERTY,
            &query,
            sizeof(query),
            &penalty,
            sizeof(penalty),
            &returned,
            nullptr)) {
        info.is_ssd_hint = penalty.IncursSeekPenalty ? 0u : 1u;
    } else {
        info.is_ssd_hint = 2u; /* Unknown — never fabricate */
    }
}

void query_geometry_and_alignment(HANDLE handle, DmDeviceInfo& info) {
    std::vector<uint8_t> geom_buf(256, 0);
    DWORD returned = 0;
    if (DeviceIoControl(
            handle,
            IOCTL_DISK_GET_DRIVE_GEOMETRY_EX,
            nullptr,
            0,
            geom_buf.data(),
            static_cast<DWORD>(geom_buf.size()),
            &returned,
            nullptr) && returned >= sizeof(DISK_GEOMETRY_EX)) {
        const auto* geom = reinterpret_cast<const DISK_GEOMETRY_EX*>(geom_buf.data());
        info.total_capacity_bytes = static_cast<uint64_t>(geom->DiskSize.QuadPart);
        info.logical_sector_size = geom->Geometry.BytesPerSector;
    }

    STORAGE_PROPERTY_QUERY align_query{};
    align_query.PropertyId = StorageAccessAlignmentProperty;
    align_query.QueryType = PropertyStandardQuery;

    STORAGE_ACCESS_ALIGNMENT_DESCRIPTOR align{};
    DWORD align_returned = 0;
    if (DeviceIoControl(
            handle,
            IOCTL_STORAGE_QUERY_PROPERTY,
            &align_query,
            sizeof(align_query),
            &align,
            sizeof(align),
            &align_returned,
            nullptr) && align_returned >= sizeof(STORAGE_ACCESS_ALIGNMENT_DESCRIPTOR)) {
        if (align.BytesPerLogicalSector > 0)
            info.logical_sector_size = align.BytesPerLogicalSector;
        if (align.BytesPerPhysicalSector > 0)
            info.physical_sector_size = align.BytesPerPhysicalSector;
    }
}

DmStatus populate_device(uint32_t device_number, DmDeviceInfo& info) {
    std::memset(&info, 0, sizeof(DmDeviceInfo));
    info.struct_size = static_cast<uint32_t>(sizeof(DmDeviceInfo));
    info.device_number = device_number;
    info.is_ssd_hint = 2u;

    const std::string utf8_path = "\\\\.\\PhysicalDrive" + std::to_string(device_number);
    copy_cstr(info.device_path, sizeof(info.device_path), utf8_path);

    /* Open strictly read-only metadata handle first (works unprivileged for many queries) */
    UniqueHandle handle(CreateFileW(
        physical_drive_path(device_number).c_str(),
        0,
        FILE_SHARE_READ | FILE_SHARE_WRITE,
        nullptr,
        OPEN_EXISTING,
        0,
        nullptr
    ));

    if (!handle.valid()) {
        const DWORD err = GetLastError();
        info.win32_last_error = err;
        set_last_error("CreateFileW failed for " + utf8_path + " (Win32 error " + std::to_string(err) + ")");
        return map_win32_error(err);
    }

    query_storage_descriptor(handle.value, info);
    query_seek_penalty(handle.value, info);
    query_geometry_and_alignment(handle.value, info);

    /* Verify whether a read-only data handle can be opened (requires elevation on Windows) */
    UniqueHandle ro_handle(CreateFileW(
        physical_drive_path(device_number).c_str(),
        GENERIC_READ,
        FILE_SHARE_READ | FILE_SHARE_WRITE,
        nullptr,
        OPEN_EXISTING,
        0,
        nullptr
    ));
    info.supports_read_only = ro_handle.valid() ? 1u : 0u;
    if (!ro_handle.valid()) {
        info.win32_last_error = GetLastError();
    }

    return DM_STATUS_OK;
}

} // namespace

DmStatus platform_enumerate_devices(DmDeviceInfo* out_devices, uint32_t capacity, uint32_t* out_count) {
    *out_count = 0;

    HDEVINFO dev_info_set = SetupDiGetClassDevsW(
        &kGuidDevInterfaceDisk,
        nullptr,
        nullptr,
        DIGCF_PRESENT | DIGCF_DEVICEINTERFACE
    );

    if (dev_info_set == INVALID_HANDLE_VALUE) {
        const DWORD err = GetLastError();
        set_last_error("SetupDiGetClassDevsW failed (Win32 error " + std::to_string(err) + ")");
        return map_win32_error(err);
    }

    struct DevInfoGuard {
        HDEVINFO h;
        ~DevInfoGuard() { SetupDiDestroyDeviceInfoList(h); }
    } guard{dev_info_set};

    std::vector<uint32_t> device_numbers;
    SP_DEVICE_INTERFACE_DATA iface_data{};
    iface_data.cbSize = sizeof(SP_DEVICE_INTERFACE_DATA);

    for (DWORD idx = 0;
         SetupDiEnumDeviceInterfaces(dev_info_set, nullptr, &kGuidDevInterfaceDisk, idx, &iface_data);
         ++idx) {
        DWORD needed = 0;
        SetupDiGetDeviceInterfaceDetailW(dev_info_set, &iface_data, nullptr, 0, &needed, nullptr);
        if (needed < sizeof(SP_DEVICE_INTERFACE_DETAIL_DATA_W)) continue;

        std::vector<uint8_t> detail_buf(needed, 0);
        auto* detail = reinterpret_cast<SP_DEVICE_INTERFACE_DETAIL_DATA_W*>(detail_buf.data());
        detail->cbSize = sizeof(SP_DEVICE_INTERFACE_DETAIL_DATA_W);

        if (!SetupDiGetDeviceInterfaceDetailW(dev_info_set, &iface_data, detail, needed, nullptr, nullptr)) {
            continue;
        }

        UniqueHandle h(CreateFileW(
            detail->DevicePath,
            0,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            nullptr,
            OPEN_EXISTING,
            0,
            nullptr
        ));
        if (!h.valid()) continue;

        STORAGE_DEVICE_NUMBER sdn{};
        DWORD returned = 0;
        if (DeviceIoControl(h.value, IOCTL_STORAGE_GET_DEVICE_NUMBER, nullptr, 0, &sdn, sizeof(sdn), &returned, nullptr)) {
            if (sdn.DeviceType == FILE_DEVICE_DISK) {
                device_numbers.push_back(sdn.DeviceNumber);
            }
        }
    }

    std::sort(device_numbers.begin(), device_numbers.end());
    device_numbers.erase(std::unique(device_numbers.begin(), device_numbers.end()), device_numbers.end());

    uint32_t written = 0;
    for (uint32_t dev_num : device_numbers) {
        if (written >= capacity) break;
        DmDeviceInfo info{};
        if (populate_device(dev_num, info) == DM_STATUS_OK) {
            out_devices[written++] = info;
        }
    }

    *out_count = written;
    return DM_STATUS_OK;
}

DmStatus platform_get_device_details(uint32_t device_number, DmDeviceInfo* out_info) {
    return populate_device(device_number, *out_info);
}

} // namespace drivemedic::native

#endif // _WIN32
