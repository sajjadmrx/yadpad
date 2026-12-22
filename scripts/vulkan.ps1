# Prepares a clean Windows build machine (GitHub's): installs the Vulkan SDK the speech engine is
# built with, and puts the Vulkan library the installer ships into src-tauri/redist.
$ErrorActionPreference = 'Stop'

$version = '1.4.321.1'
$sha256 = 'baaa4f7ca11ed3d82aa1c102b21208915485bbaa473068c763daa425cca468bd'
$name = "vulkansdk-windows-X64-$version.exe"
$installer = Join-Path $env:RUNNER_TEMP $name
$sdk = "C:\VulkanSDK\$version"

curl.exe --fail --location --retry 3 --output $installer "https://sdk.lunarg.com/sdk/download/$version/windows/$name"
if ($LASTEXITCODE) { throw 'The Vulkan SDK could not be downloaded' }

if ((Get-FileHash $installer -Algorithm SHA256).Hash -ne $sha256) { throw 'The Vulkan SDK does not match its checksum' }

$install = Start-Process $installer -Wait -PassThru -ArgumentList '--root', $sdk, '--accept-licenses', '--default-answer', '--confirm-command', 'install'
if ($install.ExitCode) { throw "The Vulkan SDK installer failed with $($install.ExitCode)" }

foreach ($file in "$sdk\Lib\vulkan-1.lib", "$sdk\Bin\glslc.exe") {
  if (-not (Test-Path $file)) { throw "The Vulkan SDK is missing $file" }
}

# The SDK installs the Vulkan runtime too, which is where the library comes from.
$library = "$env:SystemRoot\System32\vulkan-1.dll"

if (-not (Test-Path $library)) {
  $runtime = Start-Process "$sdk\Helpers\VulkanRT.exe" -Wait -PassThru -ArgumentList '/S'
  if ($runtime.ExitCode) { throw "The Vulkan runtime installer failed with $($runtime.ExitCode)" }
}

$signature = Get-AuthenticodeSignature $library
if ($signature.Status -ne 'Valid') { throw "vulkan-1.dll is not signed: $($signature.Status)" }

Copy-Item $library (Join-Path $PSScriptRoot '..\src-tauri\redist\vulkan-1.dll')
"VULKAN_SDK=$sdk" >> $env:GITHUB_ENV
