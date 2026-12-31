param([switch] $Probe)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

function Write-VoiceEvent([string] $type, [string] $text, [string] $code) {
  $payload = @{ type = $type }
  if ($text) { $payload.text = $text }
  if ($code) { $payload.code = $code }
  [Console]::Out.WriteLine(($payload | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
}

$failure = 'win-component'
$recognizer = $null
try {
  Add-Type -AssemblyName System.Speech
  $installed = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
  if ($installed.Count -eq 0) {
    $failure = 'win-no-engine'
    throw $failure
  }

  $requested = $env:MOSS_VOICE_LANGUAGE
  if (-not $requested) { $requested = [System.Globalization.CultureInfo]::CurrentUICulture.Name }
  $info = $installed | Where-Object { $_.Culture.Name -ieq $requested } | Select-Object -First 1
  if (-not $info) {
    $language = ($requested -split '-')[0]
    $info = $installed | Where-Object { $_.Culture.TwoLetterISOLanguageName -ieq $language } | Select-Object -First 1
  }
  if ($Probe) {
    $code = if ($info) { 'available' } else { 'win-language' }
    Write-VoiceEvent 'status' (($installed | ForEach-Object { $_.Culture.Name }) -join ', ') $code
    return
  }
  if (-not $info) {
    $failure = 'win-language'
    throw $failure
  }

  $failure = 'win-start'
  $recognizer = [System.Speech.Recognition.SpeechRecognitionEngine]::new($info)
  $recognizer.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
  $recognizer.InitialSilenceTimeout = [TimeSpan]::FromSeconds(10)
  $recognizer.BabbleTimeout = [TimeSpan]::FromSeconds(5)

  # Queue events for the PowerShell runspace. Speech callbacks run on .NET
  # threads which cannot safely invoke PowerShell script blocks directly.
  foreach ($name in 'AudioStateChanged', 'SpeechHypothesized', 'SpeechRecognized', 'RecognizeCompleted') {
    Register-ObjectEvent -InputObject $recognizer -EventName $name -SourceIdentifier $name | Out-Null
  }
  $reader = [System.IO.StreamReader]::new([Console]::OpenStandardInput(), [System.Text.Encoding]::UTF8)
  $failure = 'win-audio'
  $recognizer.SetInputToDefaultAudioDevice()
  $recognizer.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Multiple)
  $ready = $false
  $completion = $null
  $line = $reader.ReadLineAsync()
  while ($true) {
    # PowerShell can enqueue the completion ahead of a concurrent last result.
    # Drain the event queue one more time before closing the session.
    $finishing = $null -ne $completion
    foreach ($notification in (Get-Event | Sort-Object EventIdentifier)) {
      Remove-Event -EventIdentifier $notification.EventIdentifier
      $result = $notification.SourceEventArgs
      if (-not $ready -and (
        ($notification.SourceIdentifier -eq 'AudioStateChanged' -and $result.AudioState -in 'Silence', 'Speech') -or
        $notification.SourceIdentifier -in 'SpeechHypothesized', 'SpeechRecognized'
      )) {
        $ready = $true
        $failure = 'recognition'
        Write-VoiceEvent 'ready'
      }
      switch ($notification.SourceIdentifier) {
        'SpeechHypothesized' { if ($result.Result.Text) { Write-VoiceEvent 'interim' $result.Result.Text } }
        'SpeechRecognized' { if ($result.Result.Text) { Write-VoiceEvent 'final' $result.Result.Text } }
        'RecognizeCompleted' { $completion = $result }
      }
    }
    if ($finishing) {
      if ($completion.Error) { throw $completion.Error }
      return
    }
    if ($line.IsCompleted) {
      $json = $line.GetAwaiter().GetResult()
      if ($null -eq $json) { return }
      $command = $json | ConvertFrom-Json
      if ($command.action -eq 'cancel') { return }
      if ($command.action -eq 'stop' -and -not $completion) { $recognizer.RecognizeAsyncStop() }
      $line = $reader.ReadLineAsync()
    }
    Start-Sleep -Milliseconds 25
  }
} catch {
  if ($Probe) { Write-VoiceEvent 'status' -code $failure }
  else { Write-VoiceEvent 'error' -code $failure }
} finally {
  if ($recognizer) { $recognizer.Dispose() }
  if (-not $Probe) { Write-VoiceEvent 'end' }
}
