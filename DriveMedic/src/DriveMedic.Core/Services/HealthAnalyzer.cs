using DriveMedic.Core.Models;

namespace DriveMedic.Core.Services;

/// <summary>
/// Pure logic analyzer interpreting real SMART / NVMe readings without ever fabricating
/// missing metrics or arbitrary health percentages. Clearly separates device-reported
/// warnings from software-generated assessments.
/// </summary>
public static class HealthAnalyzer
{
    public static HealthAssessment Analyze(
        StorageDeviceInfo device,
        DeviceHealthDiagnostics? health,
        int temperatureWarningCelsius = 60)
    {
        var findings = new List<HealthFinding>();
        var deviceWarning = false;

        if (health is null || !health.SmartSupported)
        {
            var reason = health?.UsbBridgeBlockedPassthrough == true
                ? "USB enclosure blocked ATA/NVMe health passthrough."
                : "No SMART or NVMe health log was returned (standard user privileges or unsupported interface).";

            findings.Add(new HealthFinding(
                "Health Telemetry Unavailable",
                HealthSeverity.Unknown,
                IsDeviceReported: false,
                SimpleExplanation: "DriveMedic could not read built-in health counters from this drive. Run as Administrator for internal drives, or check if a USB adapter blocks SMART data.",
                TechnicalDetail: reason,
                RecommendedAction: "Re-run DriveMedic as Administrator for internal SATA/NVMe drives. For USB bridges, rely on file-system diagnostics and read-only surface checks."));

            return new HealthAssessment(
                HealthSeverity.Unknown,
                "Unavailable",
                "Built-in health data could not be retrieved from this device.",
                findings,
                RequiresAttention: false,
                HasDeviceReportedWarning: false);
        }

        if (health.SmartPredictFailure == true)
        {
            deviceWarning = true;
            findings.Add(new HealthFinding(
                "Device Predicted Failure",
                HealthSeverity.Critical,
                IsDeviceReported: true,
                SimpleExplanation: "The drive's own internal monitor warns that failure may occur soon.",
                TechnicalDetail: "IOCTL_STORAGE_PREDICT_FAILURE returned PredictFailure = 1.",
                RecommendedAction: "Back up important files or create a disk image immediately and replace the drive."));
        }

        if (health.CriticalWarningFlags is { } cw && cw != 0)
        {
            deviceWarning = true;
            findings.Add(new HealthFinding(
                "NVMe Critical Warning Active",
                HealthSeverity.Critical,
                IsDeviceReported: true,
                SimpleExplanation: "The NVMe SSD controller reported one or more critical hardware warning flags.",
                TechnicalDetail: $"NVMe Log Page 0x02 CriticalWarning = 0x{cw:X2}.",
                RecommendedAction: "Back up your data immediately and inspect the specific critical warning bits."));
        }

        if (health.MediaIntegrityErrors is { } me && me > 0)
        {
            deviceWarning = true;
            findings.Add(new HealthFinding(
                "Media & Data Integrity Errors",
                me >= 10 ? HealthSeverity.Critical : HealthSeverity.Warning,
                IsDeviceReported: true,
                SimpleExplanation: $"The drive recorded {me} unrecovered media or data integrity error(s).",
                TechnicalDetail: $"NVMe MediaErrors = {me}.",
                RecommendedAction: "Back up files to another physical drive and run a read-only surface scan if safe."));
        }

        if (health.TemperatureCelsius is { } temp)
        {
            if (temp >= temperatureWarningCelsius + 10)
            {
                findings.Add(new HealthFinding(
                    "High Drive Temperature",
                    HealthSeverity.Critical,
                    IsDeviceReported: false,
                    SimpleExplanation: $"Drive temperature is {temp} °C, well above your {temperatureWarningCelsius} °C threshold. Thermal throttling or accelerated wear may occur.",
                    TechnicalDetail: $"Temperature = {temp} °C (configured threshold: {temperatureWarningCelsius} °C).",
                    RecommendedAction: "Improve airflow or cooling and pause sustained write workloads."));
            }
            else if (temp >= temperatureWarningCelsius)
            {
                findings.Add(new HealthFinding(
                    "Elevated Drive Temperature",
                    HealthSeverity.Warning,
                    IsDeviceReported: false,
                    SimpleExplanation: $"Drive temperature is {temp} °C, at or above your {temperatureWarningCelsius} °C warning threshold.",
                    TechnicalDetail: $"Temperature = {temp} °C (configured threshold: {temperatureWarningCelsius} °C).",
                    RecommendedAction: "Monitor temperature during heavy file transfers and verify chassis ventilation."));
            }
        }

        if (health.AvailableSparePercent is { } spare && health.SpareThresholdPercent is { } threshold && spare <= threshold)
        {
            deviceWarning = true;
            findings.Add(new HealthFinding(
                "Low Available Spare Capacity",
                HealthSeverity.Critical,
                IsDeviceReported: true,
                SimpleExplanation: $"Remaining SSD spare blocks ({spare}%) have reached the manufacturer threshold ({threshold}%).",
                TechnicalDetail: $"AvailableSpare = {spare}%, AvailableSpareThreshold = {threshold}%.",
                RecommendedAction: "Plan immediate drive replacement and back up all data."));
        }

        if (health.PercentageUsed is { } used)
        {
            if (used >= 100)
            {
                findings.Add(new HealthFinding(
                    "Rated SSD Endurance Reached",
                    HealthSeverity.Warning,
                    IsDeviceReported: false,
                    SimpleExplanation: $"The SSD has reached {used}% of its manufacturer-estimated write endurance. It may still work, but failure risk increases.",
                    TechnicalDetail: $"PercentageUsed = {used}% (software threshold assessment; does not prove immediate NAND failure).",
                    RecommendedAction: "Maintain regular backups and consider upgrading the SSD."));
            }
            else if (used >= 85)
            {
                findings.Add(new HealthFinding(
                    "High SSD Endurance Usage",
                    HealthSeverity.Warning,
                    IsDeviceReported: false,
                    SimpleExplanation: $"The SSD has used {used}% of its rated write endurance.",
                    TechnicalDetail: $"PercentageUsed = {used}%.",
                    RecommendedAction: "Keep regular backups of irreplaceable data."));
            }
        }

        if (findings.Count == 0)
        {
            findings.Add(new HealthFinding(
                "No Warnings Detected",
                HealthSeverity.Healthy,
                IsDeviceReported: false,
                SimpleExplanation: $"All readable health counters for {device.DisplayName} look normal. Note that software cannot detect every form of sudden physical failure.",
                TechnicalDetail: $"Source: {health.DiagnosticSource}. No warning flags or threshold breaches observed.",
                RecommendedAction: "Continue normal backups and check health periodically."));
        }

        var maxSeverity = findings.Max(f => f.Severity);
        var label = maxSeverity switch
        {
            HealthSeverity.Critical => "Critical",
            HealthSeverity.Warning => "Caution",
            HealthSeverity.Healthy => "Healthy",
            _ => "Unavailable"
        };

        var simpleSummary = maxSeverity switch
        {
            HealthSeverity.Critical => "Immediate attention recommended. Back up data before running intensive tests.",
            HealthSeverity.Warning => "One or more warnings were observed. Review details and ensure backups are current.",
            HealthSeverity.Healthy => "All available device-reported health counters are within normal limits.",
            _ => "Health telemetry is unavailable for this device."
        };

        return new HealthAssessment(
            maxSeverity,
            label,
            simpleSummary,
            findings,
            RequiresAttention: maxSeverity is HealthSeverity.Warning or HealthSeverity.Critical,
            HasDeviceReportedWarning: deviceWarning);
    }
}
