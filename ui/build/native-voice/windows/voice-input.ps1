param([switch] $Probe)

$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Speech

$script:ended = $false

function Write-Event([string] $type, [string] $text = $null, [string] $code = $null, [string] $message = $null) {
  $payload = @{ type = $type }
  if ($null -ne $text) { $payload.text = $text }
  if ($null -ne $code) { $payload.code = $code }
  if ($null -ne $message) { $payload.message = $message }
  [Console]::Out.WriteLine(($payload | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
}

function Finish {
  if ($script:ended) { return }
  $script:ended = $true
  try { $script:recognizer.RecognizeAsyncCancel() } catch {}
  try { $script:recognizer.Dispose() } catch {}
  Write-Event 'end'
  exit 0
}

if ($Probe) {
  try {
    $installed = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
    if ($installed.Count -gt 0) {
      Write-Event 'status' $null $null 'available'
    } else {
      Write-Event 'status' $null 'unavailable' 'Windows 没有安装可用的系统语音识别语言。'
    }
  } catch {
    Write-Event 'status' $null 'unavailable' $_.Exception.Message
  }
  exit 0
}

try {
  $requestedLanguage = $env:MOSS_VOICE_LANGUAGE
  $recognizers = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
  if ($recognizers.Count -eq 0) {
    Write-Event 'error' $null 'unavailable' 'Windows 没有安装可用的系统语音识别语言。'
    exit 1
  }

  $info = $recognizers | Where-Object {
    $requestedLanguage -and $_.Culture.Name -ieq $requestedLanguage
  } | Select-Object -First 1
  if ($null -eq $info) { $info = $recognizers | Select-Object -First 1 }

  $script:recognizer = New-Object -TypeName System.Speech.Recognition.SpeechRecognitionEngine -ArgumentList $info.Culture
  $script:recognizer.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
  $script:recognizer.InitialSilenceTimeout = [TimeSpan]::FromSeconds(10)
  $script:recognizer.BabbleTimeout = [TimeSpan]::FromSeconds(5)
  $script:recognizer.add_SpeechHypothesized({
    param($sender, $event)
    if (-not $script:ended -and $event.Result.Text) { Write-Event 'interim' $event.Result.Text }
  })
  $script:recognizer.add_SpeechRecognized({
    param($sender, $event)
    if (-not $script:ended -and $event.Result.Text) { Write-Event 'final' $event.Result.Text }
  })
  $script:recognizer.add_RecognizeCompleted({
    param($sender, $event)
    if ($event.Error -and -not $script:ended) {
      Write-Event 'error' $null 'recognition' $event.Error.Message
    }
    Finish
  })
  $script:recognizer.SetInputToDefaultAudioDevice()
  $script:recognizer.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Multiple)
  Write-Event 'ready'

  while ($null -ne ($line = [Console]::In.ReadLine())) {
    if (-not $line) { continue }
    try { $command = $line | ConvertFrom-Json } catch { continue }
    if ($command.action -eq 'stop') {
      $script:recognizer.RecognizeAsyncStop()
    } elseif ($command.action -eq 'cancel') {
      Finish
    }
  }
  Finish
} catch {
  Write-Event 'error' $null 'audio' $_.Exception.Message
  exit 1
}
