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
  # System.Speech asks for Length and Seek(0, Current) even for live PCM.
  # Report a forward-only stream, without keeping a copy of the recording.
  Add-Type -TypeDefinition @'
using System;
using System.IO;

public sealed class VoicePcmStream : Stream {
  private readonly Stream input = Console.OpenStandardInput();
  private long position;
  public override bool CanRead { get { return true; } }
  public override bool CanWrite { get { return false; } }
  public override bool CanSeek { get { return false; } }
  public override long Length { get { return long.MaxValue; } }
  public override long Position {
    get { return position; }
    set { throw new NotSupportedException(); }
  }

  public override long Seek(long offset, SeekOrigin origin) {
    if (origin == SeekOrigin.Current && offset == 0) return position;
    throw new NotSupportedException();
  }

  public override int Read(byte[] buffer, int offset, int count) {
    int total = 0;
    while (total < count) {
      int n = input.Read(buffer, offset + total, count - total);
      if (n == 0) break;
      total += n;
    }
    position += total;
    return total;
  }

  public override void Flush() {}
  public override void SetLength(long value) { throw new NotSupportedException(); }
  public override void Write(byte[] buffer, int offset, int count) { throw new NotSupportedException(); }
}
'@
  $recognizer = [System.Speech.Recognition.SpeechRecognitionEngine]::new($info)
  $recognizer.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
  $recognizer.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(600)
  $recognizer.EndSilenceTimeoutAmbiguous = [TimeSpan]::FromMilliseconds(1000)

  # Queue events for the PowerShell runspace. Speech callbacks run on .NET
  # threads which cannot safely invoke PowerShell script blocks directly.
  foreach ($name in 'AudioStateChanged', 'SpeechHypothesized', 'SpeechRecognized', 'SpeechRecognitionRejected', 'RecognizeCompleted') {
    Register-ObjectEvent -InputObject $recognizer -EventName $name -SourceIdentifier $name | Out-Null
  }
  $failure = 'win-audio'
  $format = [System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(
    16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono
  )
  $recognizer.SetInputToAudioStream([VoicePcmStream]::new(), $format)
  $recognizer.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Multiple)
  $ready = $false
  $completion = $null
  $lastResult = $null
  $rejected = $false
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
        'SpeechRecognized' {
          if ($result.Result.Text) {
            $lastResult = $result.Result
            Write-VoiceEvent 'final' $lastResult.Text
          }
        }
        'SpeechRecognitionRejected' {
          $rejected = $true
          Write-VoiceEvent 'interim' ''
        }
        'RecognizeCompleted' { $completion = $result }
      }
    }
    if ($finishing) {
      if ($completion.Error) { throw $completion.Error }
      if ($completion.Result.Text -and -not [object]::ReferenceEquals($lastResult, $completion.Result)) {
        $lastResult = $completion.Result
        Write-VoiceEvent 'final' $lastResult.Text
      }
      if (-not $lastResult) {
        $code = if ($rejected) { 'win-rejected' } else { 'win-no-speech' }
        Write-VoiceEvent 'error' -code $code
      }
      return
    }
    Start-Sleep -Milliseconds 25
  }
} catch {
  if ($Probe) { Write-VoiceEvent 'status' -code $failure }
  else { Write-VoiceEvent 'error' -code $failure }
} finally {
  if ($recognizer) {
    Get-EventSubscriber | Unregister-Event
    $recognizer.SetInputToNull()
    $recognizer.Dispose()
  }
  if (-not $Probe) { Write-VoiceEvent 'end' }
}
