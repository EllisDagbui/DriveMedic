# DriveMedic Architecture — Milestone 1

## Separation of Responsibilities
- `DriveMedic.Native` (C++20 / MSVC x64 DLL): Win32 `SetupDiGetClassDevsW`, `CreateFileW`, `DeviceIoControl`, `IOCTL_STORAGE_QUERY_PROPERTY`, `IOCTL_DISK_GET_DRIVE_GEOMETRY_EX`, NVMe Health Info Log Page `0x02`, and `IOCTL_STORAGE_PREDICT_FAILURE`. Exports a versioned, `#pragma pack(push, 8)` C ABI (`drivemedic_native.h`).
- `DriveMedic.Core` (.NET 8): Domain models with explicit nullable health fields, `SafetyPolicyService` enforcing read-only defaults and Simple Mode write guards, and clean interfaces.
- `DriveMedic.Infrastructure` (.NET 8): Strict P/Invoke bindings matching native struct sizes, `NativeStorageService` (async off-UI-thread calls), `DeviceWatcherService` (`WM_DEVICECHANGE` arrival/disconnect handling), atomic JSON settings, and structured JSONL logger.
- `DriveMedic.Data` (.NET 8): SQLite repository (`Microsoft.Data.Sqlite`) using WAL mode, schema versioning, and parameterized queries.
- `DriveMedic.App` (.NET 8 WPF x64): Dark-charcoal desktop UI with Simple Mode and Advanced Mode operating against the same `IStorageService`.

## Safety Guarantees
1. Initial diagnostics never request `GENERIC_WRITE`.
2. Missing SMART/NVMe attributes use explicit bitmasks (`DmHealthFieldMask`) and C# nullable properties — never fabricated numbers.
3. USB-to-SATA / USB-to-NVMe bridge restrictions are surfaced explicitly (`is_usb_bridge_blocked`).
4. Destructive modules (File System Repair, Partition Manager, Disk Imaging/Cloning, Capacity Write Verification) remain unavailable until safety confirmation workflows are implemented in later milestones.
5. `DriveMedic.App` runs as `asInvoker` and requests elevation explicitly only when reading protected raw device health pages.
