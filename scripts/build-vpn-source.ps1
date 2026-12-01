#Requires -Version 5.1
param(
    [ValidateSet('amd64','arm64')][string]$Arch = 'amd64',
    [ValidateSet('openvpn','softether')][string]$Engine = 'openvpn',
    [switch]$CheckPrerequisites,
    [switch]$Force,
    [switch]$AllowInstalledOpenVPN
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Push-Location $root
$targetZip = if ($Engine -eq 'openvpn') {
    Join-Path $root "internal/vpn/payload/windows-$Arch.zip"
} else {
    Join-Path $root "internal/vpn/payload/windows-$Arch-softether.zip"
}
if (-not $Force -and (Test-Path -LiteralPath $targetZip) -and ((Get-Item -LiteralPath $targetZip).Length -gt 0)) {
    $checkArgs = @('scripts/prepare-vpn-runtime.py', '--check-cached', '--engine', $Engine, '--arch', $Arch)
    if ($AllowInstalledOpenVPN -and $Engine -eq 'openvpn') {
        $checkArgs += '--allow-installed-openvpn'
    }
    & python @checkArgs
    if ($LASTEXITCODE -eq 0) {
        Write-Output "Verified cached VPN runtime payload for $Engine ($Arch) at $targetZip. Skipping rebuild."
        Pop-Location
        return
    }
    Write-Output "Cached VPN runtime payload for $Engine ($Arch) is stale or invalid; rebuilding..."
}
if ($Engine -eq 'softether' -and $Arch -eq 'arm64') {
    throw 'The optional SoftEther source target currently supports AMD64. Its ARM64 hamcore host-tool build is not integrated.'
}
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
if (-not (Test-Path -LiteralPath $vswhere)) {
    if ($AllowInstalledOpenVPN -and $Engine -eq 'openvpn') {
        $installedOpenVPN = Join-Path ${env:ProgramFiles} 'OpenVPN/bin'
        if (Test-Path -LiteralPath (Join-Path $installedOpenVPN 'openvpn.exe')) {
            $stage = Join-Path $root ('build/bin/runtime-' + $Engine + '-' + $Arch + '-' + [guid]::NewGuid().ToString('N'))
            New-Item -ItemType Directory -Path $stage -ErrorAction SilentlyContinue | Out-Null
            Copy-Item -LiteralPath (Join-Path $installedOpenVPN 'openvpn.exe') -Destination $stage
            Copy-Item -LiteralPath (Join-Path $installedOpenVPN 'tapctl.exe') -Destination $stage
            Get-ChildItem -LiteralPath $installedOpenVPN -Filter '*.dll' -File | Copy-Item -Destination $stage
            @{ engine='openvpn'; arch=$Arch; provenance='installed-local' } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $stage 'source-build.json') -Encoding UTF8
            & python @('scripts/prepare-vpn-runtime.py','--allow-installed-openvpn','--arch',$Arch,'--runtime-dir',$stage)
            if ($LASTEXITCODE -ne 0) { throw "prepare-vpn-runtime.py failed with exit code $LASTEXITCODE" }
            Pop-Location
            return
        }
    }
    throw 'Building upstream VPN sources requires Visual Studio 2022 C++ Build Tools. Nothing was installed. Use the Windows CI build or an existing native build environment (or pass -AllowInstalledOpenVPN for local dev builds).'
}
$vs = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (-not $vs) { throw 'Visual Studio C++ tools were not found.' }
$cmake = Join-Path $vs 'Common7/IDE/CommonExtensions/Microsoft/CMake/CMake/bin/cmake.exe'
if (-not (Test-Path -LiteralPath $cmake)) { $cmake = (Get-Command cmake -ErrorAction Stop).Source }
if ($CheckPrerequisites) { Write-Output "Native tools found: $vs"; exit 0 }

function Invoke-Checked([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE" }
}

try {
    Invoke-Checked git @('submodule','update','--init','--recursive','--depth','1','third_party/openvpn','third_party/softether','third_party/vcpkg')
    $env:VCPKG_ROOT = Join-Path $root 'third_party/vcpkg'
    $vcpkgExe = Join-Path $env:VCPKG_ROOT 'vcpkg.exe'
    if (-not (Test-Path -LiteralPath $vcpkgExe)) {
        $preinstalled = @($env:VCPKG_INSTALLATION_ROOT, 'C:\vcpkg') |
            Where-Object { $_ -and (Test-Path -LiteralPath (Join-Path $_ 'vcpkg.exe')) } |
            Select-Object -First 1
        if ($preinstalled) {
            Copy-Item -LiteralPath (Join-Path $preinstalled 'vcpkg.exe') -Destination $vcpkgExe
            Write-Output "Reused pre-installed vcpkg.exe from $preinstalled"
        } else {
            for ($attempt = 1; $attempt -le 3; $attempt++) {
                & (Join-Path $env:VCPKG_ROOT 'bootstrap-vcpkg.bat') -disableMetrics
                if ($LASTEXITCODE -eq 0) { break }
                if ($attempt -eq 3) { throw "bootstrap-vcpkg.bat failed after 3 attempts (exit code $LASTEXITCODE)" }
                Start-Sleep -Seconds (5 * $attempt)
            }
        }
    }
    $source = Join-Path $root "third_party/$Engine"
    $build = Join-Path $root "build/bin/native-$Engine-$Arch"
    $stage = Join-Path $root ('build/bin/runtime-' + $Engine + '-' + $Arch + '-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $stage | Out-Null
    $nativeArch = if ($Arch -eq 'amd64') { 'x64' } else { 'arm64' }
    if ($Engine -eq 'openvpn') {
        Push-Location $source
        try {
            Invoke-Checked $cmake @('--preset',"win-$Arch-release",'-B',$build,'-DBUILD_TESTING=OFF')
            Invoke-Checked $cmake @('--build',$build,'--config','Release','--target','openvpn','tapctl','--parallel','2')
        } finally { Pop-Location }
        Copy-Item -LiteralPath (Join-Path $build 'Release/openvpn.exe') -Destination $stage
        Copy-Item -LiteralPath (Join-Path $build 'src/tapctl/Release/tapctl.exe') -Destination $stage
        Copy-Item -Path (Join-Path $build "vcpkg_installed/$nativeArch-windows-ovpn/bin/*.dll") -Destination $stage
        $notices = Join-Path $stage 'licenses'
        New-Item -ItemType Directory -Path $notices | Out-Null
        Get-ChildItem -Path (Join-Path $build "vcpkg_installed/$nativeArch-windows-ovpn/share/*/copyright") -File | ForEach-Object {
            Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $notices ($_.Directory.Name + '-copyright.txt'))
        }
        $crt = Get-ChildItem -Path (Join-Path $vs "VC/Redist/MSVC/*/$nativeArch/Microsoft.VC*.CRT") -Directory | Sort-Object FullName -Descending | Select-Object -First 1
        if (-not $crt) { throw "VC runtime redistributable files missing for $nativeArch" }
        Copy-Item -Path (Join-Path $crt.FullName '*.dll') -Destination $stage
    } else {
        # Use SoftEther's upstream ClangCL/static-runtime configuration.
        Invoke-Checked $cmake @('-S',$source,'-B',$build,'-G','Visual Studio 17 2022','-A',$nativeArch,'-T','ClangCL',
            "-DCMAKE_TOOLCHAIN_FILE=$env:VCPKG_ROOT/scripts/buildsystems/vcpkg.cmake",
            "-DVCPKG_TARGET_TRIPLET=$nativeArch-windows-static",'-DBUILD_NUMBER=5190')
        Invoke-Checked $cmake @('--build',$build,'--config','Release','--target','vpnclient','vpncmd','vpndrvinst','hamcore-archive-build','--parallel','2')
        $searchDirs = @($build, (Join-Path $source 'src/bin/hamcore'))
        foreach ($name in @('vpnclient.exe','vpncmd.exe','vpndrvinst.exe','hamcore.se2')) {
            $file = Get-ChildItem -LiteralPath $searchDirs -Filter $name -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
            if (-not $file) { throw "SoftEther build did not produce $name" }
            Copy-Item -LiteralPath $file.FullName -Destination $stage
        }
        $notices = Join-Path $stage 'licenses'
        New-Item -ItemType Directory -Path $notices | Out-Null
        Copy-Item -LiteralPath (Join-Path $source 'LICENSE') -Destination $notices
        Copy-Item -LiteralPath (Join-Path $source 'src/bin/hamcore/SOURCES_OF_BINARY_FILES.TXT') -Destination $notices
    }
    $commit = (& git -C $source rev-parse HEAD).Trim()
    @{ engine=$Engine; arch=$Arch; commit=$commit } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $stage 'source-build.json') -Encoding UTF8
    if ($Engine -eq 'openvpn') {
        Invoke-Checked python @('scripts/prepare-vpn-runtime.py','--arch',$Arch,'--runtime-dir',$stage)
    } else {
        Invoke-Checked python @('scripts/prepare-vpn-runtime.py','--engine','softether','--arch',$Arch,'--runtime-dir',$stage)
    }
} finally { Pop-Location }
