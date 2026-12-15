#requires -Version 7.4
# Read only public Zenodo record pages and their matching file links. Never open documents.
param(
  [Parameter(Mandatory)][string]$Cache,
  [switch]$Screen
)
$ErrorActionPreference = "Stop"
$dir = [IO.Path]::GetFullPath($Cache, (Get-Location).Path)
[IO.Directory]::CreateDirectory($dir) | Out-Null
$ledger = Join-Path $dir ("acquisition-landing-" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + ".jsonl")
if (Test-Path -LiteralPath $ledger) { throw "Existing attempt" }
function Read-SampleSet([string]$Name) {
  Get-Content -LiteralPath (Join-Path $PSScriptRoot "sets/$Name.json") -Raw -Encoding utf8 | ConvertFrom-Json
}
$originals = (Read-SampleSet "archive").samples
$missing = @((Read-SampleSet "online").excluded | Where-Object { $_.reason -eq "http-403" })
$candidates = @($originals | Where-Object { $_.source -like "zenodo-*" -and $_.id -in $missing.id })
if ($candidates.Count -ne 108) { throw "Unexpected frame" }
if (!$Screen) {
  $published = (Read-SampleSet "landing").samples
  $candidates = @($candidates | Where-Object { $_.id -in $published.id })
  if (!$published.Count -or $published.Count -ne $candidates.Count) { throw "Unexpected public sample" }
}

function Write-AcquisitionLine([string]$Step, [string]$Status, [int]$Attempt = 0, [string]$Hash = "") {
  $row = [ordered]@{
    time = [DateTimeOffset]::UtcNow.ToString("o")
    id = $sample.id
    step = $Step
    status = $Status
    attempt = $Attempt
    sha256 = $Hash
  }
  Add-Content -LiteralPath $ledger -Encoding utf8NoBOM -Value ($row | ConvertTo-Json -Compress)
}

$clock = [Diagnostics.Stopwatch]::StartNew()
$next = 0
$denials = 0
$halt = $false
function Get-RecordResource([uri]$Uri, [string]$Step) {
  for ($attempt = 1; $attempt -le 2; $attempt++) {
    $delay = $script:next - $clock.ElapsedMilliseconds
    if ($delay -gt 0) { Start-Sleep -Milliseconds $delay }
    $status = "network"
    $seconds = 11
    $web = $null
    try {
      $web = Invoke-WebRequest -Uri $Uri -SkipHttpErrorCheck -MaximumRedirection 0 -ConnectionTimeoutSeconds 45 -OperationTimeoutSeconds 75 -ProgressAction SilentlyContinue
      $status = "http-" + $web.StatusCode
    } catch {
      if ($_.Exception.Response) { $status = "http-" + [int]$_.Exception.Response.StatusCode }
    }
    Write-AcquisitionLine $Step $status $attempt
    if ($status -eq "http-429") {
      $seconds = 60
      if ($web) {
        $after = @($web.Headers["Retry-After"])[0]
        if ($after -match '^\d+$') { $seconds = [Math]::Max(60, [int]$after) }
        elseif ($after) {
          $time = [DateTimeOffset]::Parse([string]$after)
          $seconds = [Math]::Max(60, [int][Math]::Ceiling(($time - [DateTimeOffset]::UtcNow).TotalSeconds))
        }
      }
      if ($attempt -eq 2 -or $seconds -gt 1800) { $script:halt = $true }
    }
    if ($status -in "http-401","http-403") {
      $script:denials++
      if ($script:denials -ge 3) { $script:halt = $true }
    } else { $script:denials = 0 }
    $retry = $status -match '^(network|http-5\d\d|http-429)$'
    if ($retry) { $seconds = [Math]::Max(30, $seconds) }
    $script:next = $clock.ElapsedMilliseconds + 1000 * $seconds
    if ($status -eq "http-200" -and $web) { return @{ ok = $true; response = $web } }
    if (!$retry -or $attempt -eq 2 -or $script:halt) { return @{ ok = $false; reason = $status } }
  }
}

$pages = @{}
function Save-ListedFile([object]$Entry) {
  if ($Entry.id -cnotmatch '^[DPX]\d{3}$' -or $Entry.fmt -cnotin "docx","pptx","xlsx" -or
      $Entry.sha256 -cnotmatch '^[0-9a-f]{64}$' -or $Entry.bytes -le 0 -or $Entry.bytes -gt 40000000 -or
      $Entry.url -cnotmatch '^https://zenodo\.org/api/records/(\d+)/files/([^/?#]+)/content$') { throw "Unexpected manifest" }
  $record = $Matches[1]
  $name = [Uri]::UnescapeDataString($Matches[2])
  if ($name -match '[/\\\x00-\x1f]' -or !$name.EndsWith("." + $Entry.fmt, [StringComparison]::OrdinalIgnoreCase)) { throw "Unexpected filename" }
  $file = Join-Path $dir ($Entry.id + "." + $Entry.fmt)
  if (Test-Path -LiteralPath $file) {
    if ((Get-Item -LiteralPath $file).Length -ne $Entry.bytes -or (Get-FileHash -LiteralPath $file).Hash -ne $Entry.sha256) { throw "Cache changed" }
    return "cache"
  }
  if ($script:halt) { return "not-attempted" }
  $page = [Uri]"https://zenodo.org/records/$record"
  if (!$pages.ContainsKey($record)) {
    $view = Get-RecordResource $page "record"
    if (!$view.ok) { $pages[$record] = @{ reason = $view.reason } }
    else {
      $links = foreach ($a in $view.response.Links) {
        if (!$a.href -or $a.href -notmatch '\?download=1$') { continue }
        $link = $null
        if ([Uri]::TryCreate($page, [string]$a.href, [ref]$link) -and
            $link.Scheme -eq "https" -and $link.Host -eq "zenodo.org" -and $link.IsDefaultPort -and
            !$link.UserInfo -and !$link.Fragment -and $link.Query -ceq "?download=1" -and
            $link.AbsolutePath -cmatch "^/records/$record/files/[^/]+$") { $link }
      }
      $pages[$record] = @{ urls = @($links | Sort-Object -Property AbsoluteUri -Unique -CaseSensitive) }
    }
  }
  if ($pages[$record].reason) { return "page-" + $pages[$record].reason }
  $target = @($pages[$record].urls | Where-Object { [Uri]::UnescapeDataString($_.Segments[-1]) -ceq $name })
  if ($target.Count -ne 1) { return "no-unique-link" }
  $result = Get-RecordResource $target[0] "file"
  if (!$result.ok) { return "file-" + $result.reason }
  $body = $result.response
  if ($body.RawContentLength -ne $Entry.bytes) { return "length" }
  $bytes = $body.RawContentStream.ToArray()
  if ([Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)) -ne $Entry.sha256) { return "digest" }
  $stream = [IO.File]::Open($file, [IO.FileMode]::CreateNew)
  try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() }
  return "verified"
}

$completed = 0
$verified = 0
foreach ($sample in $candidates) {
  $status = Save-ListedFile $sample
  $completed++
  if ($status -in "verified","cache") { $verified++ }
  Write-AcquisitionLine "item" $status 0 $sample.sha256
  Write-Output "$completed / $($candidates.Count) $($sample.id) $status"
}
Write-Output "$verified / $completed byte-identical. Check the acquisition log."
if (!$Screen -and $verified -ne $completed) { throw "Missing public inputs. Preserve the log and report the gap." }
