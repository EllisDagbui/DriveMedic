#ifndef DRIVEMEDIC_NATIVE_H
#define DRIVEMEDIC_NATIVE_H

#include <stdint.h>
#include <stddef.h>

#ifdef _WIN32
  #ifdef DRIVEMEDIC_NATIVE_EXPORTS
    #define DM_API __declspec(dllexport)
  #else
    #define DM_API __declspec(dllimport)
  #endif
  #define DM_CALL __cdecl
#else
  #define DM_API __attribute__((visibility("default")))
  #define DM_CALL
#endif

#ifdef __cplusplus
extern "C" {
#endif

/* ABI handshake version — must match C# NativeStorageInterop.ExpectedAbiVersion */
#define DM_ABI_VERSION_MAJOR 1u
#define DM_ABI_VERSION_MINOR 0u
#define DM_MAX_PATH_CHARS    260u
#define DM_MAX_TEXT_CHARS    128u
#define DM_MAX_ERROR_CHARS   512u
#define DM_MAX_DEVICES       64u

/* Status codes returned by all exported C ABI functions */
typedef int32_t DmStatus;
enum DmStatusCode {
    DM_STATUS_OK                   = 0,
    DM_STATUS_ERR_INVALID_ARG      = -1,
    DM_STATUS_ERR_BUFFER_TOO_SMALL = -2,
    DM_STATUS_ERR_ACCESS_DENIED    = -3,
    DM_STATUS_ERR_NOT_FOUND        = -4,
    DM_STATUS_ERR_NOT_SUPPORTED    = -5,
    DM_STATUS_ERR_DEVICE_REMOVED   = -6,
    DM_STATUS_ERR_IO_FAILURE       = -7,
    DM_STATUS_ERR_PLATFORM         = -8,
    DM_STATUS_ERR_OUT_OF_MEMORY    = -9,
    DM_STATUS_ERR_ABI_MISMATCH     = -10
};

/* Bus / storage protocol classification */
typedef int32_t DmBusType;
enum DmBusTypeCode {
    DM_BUS_UNKNOWN = 0,
    DM_BUS_ATA     = 1,
    DM_BUS_SATA    = 2,
    DM_BUS_NVME    = 3,
    DM_BUS_USB     = 4,
    DM_BUS_SD      = 5,
    DM_BUS_MMC     = 6,
    DM_BUS_SCSI    = 7,
    DM_BUS_VIRTUAL = 8
};

/* Explicit availability flags — never fabricate missing SMART/NVMe fields */
enum DmHealthFieldMask {
    DM_HEALTH_HAS_TEMPERATURE        = 1u << 0,
    DM_HEALTH_HAS_POWER_ON_HOURS     = 1u << 1,
    DM_HEALTH_HAS_POWER_CYCLES       = 1u << 2,
    DM_HEALTH_HAS_PERCENTAGE_USED    = 1u << 3,
    DM_HEALTH_HAS_AVAILABLE_SPARE    = 1u << 4,
    DM_HEALTH_HAS_SPARE_THRESHOLD    = 1u << 5,
    DM_HEALTH_HAS_MEDIA_ERRORS       = 1u << 6,
    DM_HEALTH_HAS_CRITICAL_WARNING   = 1u << 7,
    DM_HEALTH_HAS_HOST_READ_UNITS    = 1u << 8,
    DM_HEALTH_HAS_HOST_WRITE_UNITS   = 1u << 9,
    DM_HEALTH_HAS_SMART_PREDICTION   = 1u << 10
};

#pragma pack(push, 8)

typedef struct DmAbiInfo {
    uint32_t struct_size;
    uint32_t abi_major;
    uint32_t abi_minor;
    uint32_t platform_is_windows;
    uint32_t device_info_struct_size;
    uint32_t health_info_struct_size;
} DmAbiInfo;

typedef struct DmDeviceInfo {
    uint32_t struct_size;
    uint32_t device_number;
    uint64_t total_capacity_bytes;
    uint32_t logical_sector_size;
    uint32_t physical_sector_size;
    DmBusType bus_type;
    uint32_t is_removable;
    uint32_t is_ssd_hint;           /* 1 = SSD, 0 = HDD/Rotational, 2 = Unknown */
    uint32_t is_usb_bridge;         /* 1 if behind USB-to-SATA/NVMe bridge */
    uint32_t supports_read_only;    /* 1 if read-only handle opened cleanly */
    uint32_t win32_last_error;
    char device_path[DM_MAX_PATH_CHARS];
    char vendor[DM_MAX_TEXT_CHARS];
    char model[DM_MAX_TEXT_CHARS];
    char serial_number[DM_MAX_TEXT_CHARS];
    char firmware_revision[DM_MAX_TEXT_CHARS];
} DmDeviceInfo;

typedef struct DmHealthInfo {
    uint32_t struct_size;
    uint32_t device_number;
    uint32_t available_fields_mask; /* Bitmask of DmHealthFieldMask */
    uint32_t smart_supported;       /* 1 if ATA SMART or NVMe Log 0x02 succeeded */
    uint32_t is_usb_bridge_blocked; /* 1 if USB bridge blocked passthrough */
    int32_t  temperature_celsius;
    uint64_t power_on_hours;
    uint64_t power_cycle_count;
    uint32_t percentage_used;
    uint32_t available_spare_pct;
    uint32_t spare_threshold_pct;
    uint64_t media_integrity_errors;
    uint32_t critical_warning_flags;
    uint64_t host_reads_512k_units;
    uint64_t host_writes_512k_units;
    uint32_t smart_predict_failure; /* 1 = failing predicted, 0 = nominal */
    uint32_t win32_last_error;
    char diagnostic_source[DM_MAX_TEXT_CHARS]; /* e.g., "NVMe Log Page 0x02", "Unavailable" */
} DmHealthInfo;

#pragma pack(pop)

/* Core Milestone 1 Read-Only C ABI Exports */
DM_API DmStatus DM_CALL dm_get_abi_info(DmAbiInfo* out_info);
DM_API DmStatus DM_CALL dm_enumerate_devices(
    DmDeviceInfo* out_devices,
    uint32_t capacity,
    uint32_t* out_count
);
DM_API DmStatus DM_CALL dm_get_device_details(
    uint32_t device_number,
    DmDeviceInfo* out_info
);
DM_API DmStatus DM_CALL dm_get_health_diagnostics(
    uint32_t device_number,
    DmHealthInfo* out_health
);
DM_API DmStatus DM_CALL dm_get_last_error_message(
    char* out_buffer,
    uint32_t buffer_size
);
DM_API const char* DM_CALL dm_status_to_string(DmStatus status);

#ifdef __cplusplus
}
#endif

#endif /* DRIVEMEDIC_NATIVE_H */
