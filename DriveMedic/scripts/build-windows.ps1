# DriveMedic — Milestone 1 Build, Test, Publish & Packaging (Windows 10/11 x64)
param(
    [ValidateSet("Debug", "Release")]
    [string]$Configuration = "Release",
    [string]$Version = "0.1.0",
    [switch]$Publish,
    [switch]$BuildInstaller
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Push-Location $RepoRoot

try {
    Write-Host "=== DriveMedic Build ($Configuration | x64 | v$Version) ==="

    # 1. Verify required toolchain
    foreach ($tool in @("dotnet", "msbuild")) {
        if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
            throw "Required tool '$tool' not found. Install .NET 8 SDK and Visual Studio 2022 C++ Desktop Workload (v143)."
        }
    }

    # 2. Build Native C++ DLL (static CRT /MT, pinned output under bin\x64\<Configuration>\)
    Write-Host "--- Building DriveMedic.Native (x64 $Configuration) ---"
    & msbuild "src\DriveMedic.Native\DriveMedic.Native.vcxproj" `
        /p:Configuration=$Configuration `
        /p:Platform=x64 `
        /m
    if ($LASTEXITCODE -ne 0) { throw "DriveMedic.Native build failed." }

    $nativeDll = Join-Path $RepoRoot "src\DriveMedic.Native\bin\x64\$Configuration\DriveMedic.Native.dll"
    if (-not (Test-Path $nativeDll)) {
        throw "Expected native DLL missing at $nativeDll"
    }

    # 3. Restore and build managed projects
    Write-Host "--- Restoring NuGet packages ---"
    & dotnet restore "src\DriveMedic.App\DriveMedic.App.csproj" -r win-x64 -p:SelfContained=true
    & dotnet restore "tests\DriveMedic.UnitTests\DriveMedic.UnitTests.csproj"
    & dotnet restore "tests\DriveMedic.IntegrationTests\DriveMedic.IntegrationTests.csproj"

    Write-Host "--- Building DriveMedic.App ---"
    & dotnet build "src\DriveMedic.App\DriveMedic.App.csproj" `
        -c $Configuration `
        -r win-x64 `
        --no-restore `
        -p:Version=$Version `
        -p:RequireNativeDll=true
    if ($LASTEXITCODE -ne 0) { throw "DriveMedic.App build failed." }

    # 4. Run automated unit & read-only integration tests
    Write-Host "--- Running tests ---"
    & dotnet test "tests\DriveMedic.UnitTests\DriveMedic.UnitTests.csproj" -c $Configuration --no-restore
    if ($LASTEXITCODE -ne 0) { throw "Unit tests failed." }
    & dotnet test "tests\DriveMedic.IntegrationTests\DriveMedic.IntegrationTests.csproj" -c $Configuration --no-restore
    if ($LASTEXITCODE -ne 0) { throw "Integration tests failed." }

    if ($Publish -or $BuildInstaller) {
        $portableDir = Join-Path $RepoRoot "artifacts\portable"
        if (Test-Path $portableDir) { Remove-Item $portableDir -Recurse -Force }

        Write-Host "--- Publishing self-contained win-x64 portable package ---"
        & dotnet publish "src\DriveMedic.App\DriveMedic.App.csproj" `
            -c $Configuration `
            -r win-x64 `
            --self-contained true `
            --no-restore `
            -p:Version=$Version `
            -p:PublishSingleFile=false `
            -p:RequireNativeDll=true `
            -o $portableDir
        if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed." }

        # Verify required executables and native libraries
        foreach ($required in @("DriveMedic.App.exe", "DriveMedic.Native.dll")) {
            $path = Join-Path $portableDir $required
            if (-not (Test-Path $path)) {
                throw "Published package is missing required file: $required"
            }
        }
        $sqliteMatches = Get-ChildItem -Path $portableDir -Recurse -Filter "e_sqlite3.dll"
        if (-not $sqliteMatches) {
            throw "Published package is missing SQLite native dependency: e_sqlite3.dll"
        }

        Write-Host "Portable package verified at: $portableDir"
    }

    if ($BuildInstaller) {
        if (-not (Get-Command "iscc" -ErrorAction SilentlyContinue)) {
            throw "Inno Setup compiler (iscc) not found in PATH. Install Inno Setup 6 to build the Windows installer."
        }
        $installerDir = Join-Path $RepoRoot "artifacts\installer"
        New-Item -ItemType Directory -Force -Path $installerDir | Out-Null

        Write-Host "--- Building Windows Installer (Inno Setup 6) ---"
        & iscc "/DMyAppVersion=$Version" "/DSourceDir=$RepoRoot\artifacts\portable" "/DOutputDir=$installerDir" "installer\DriveMedic.iss"
        if ($LASTEXITCODE -ne 0) { throw "Inno Setup installer build failed." }
        Write-Host "Installer built in: $installerDir"
    }

    Write-Host "Build complete."
}
finally {
    Pop-Location
}
