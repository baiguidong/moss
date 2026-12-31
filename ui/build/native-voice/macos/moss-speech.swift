import AVFoundation
import Darwin
import Foundation
import Speech

struct Command: Decodable {
  let action: String
  let language: String?
}

let outputLock = NSLock()
var audioEngine: AVAudioEngine?
var recognitionRequest: SFSpeechAudioBufferRecognitionRequest?
var recognitionTask: SFSpeechRecognitionTask?
var speechRecognizer: SFSpeechRecognizer?
var speechRecognizerLanguage: String?
var warmupRequest: SFSpeechAudioBufferRecognitionRequest?
var warmupTask: SFSpeechRecognitionTask?
var recognitionActive = false
var recognitionGeneration = 0

func writeEvent(_ type: String, text: String? = nil, code: String? = nil, message: String? = nil) {
  var value: [String: String] = ["type": type]
  if let text { value["text"] = text }
  if let code { value["code"] = code }
  if let message { value["message"] = message }
  guard let data = try? JSONSerialization.data(withJSONObject: value),
        let line = String(data: data, encoding: .utf8) else { return }
  outputLock.lock()
  FileHandle.standardOutput.write(Data((line + "\n").utf8))
  outputLock.unlock()
}

func stopCapture() {
  audioEngine?.stop()
  audioEngine?.inputNode.removeTap(onBus: 0)
  audioEngine = nil
  recognitionRequest?.endAudio()
  recognitionRequest = nil
}

func endRecognition() {
  if !recognitionActive { return }
  recognitionActive = false
  recognitionGeneration += 1
  stopCapture()
  recognitionTask?.cancel()
  recognitionTask = nil
  writeEvent("end")
}

func fail(_ code: String, _ message: String) {
  writeEvent("error", code: code, message: message)
  endRecognition()
}

func cancelWarmup() {
  warmupRequest?.endAudio()
  warmupRequest = nil
  warmupTask?.cancel()
  warmupTask = nil
}

func warmSpeech(language: String) {
  guard !recognitionActive else { return }
  guard SFSpeechRecognizer.authorizationStatus() == .authorized else { return }
  guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: language)),
        recognizer.isAvailable else { return }
  speechRecognizer = recognizer
  speechRecognizerLanguage = language
  cancelWarmup()

  let request = SFSpeechAudioBufferRecognitionRequest()
  request.shouldReportPartialResults = false
  if recognizer.supportsOnDeviceRecognition {
    request.requiresOnDeviceRecognition = true
  }
  guard let format = AVAudioFormat(standardFormatWithSampleRate: 16000, channels: 1),
        let silence = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 16000),
        let samples = silence.floatChannelData?[0] else { return }
  silence.frameLength = 16000
  memset(samples, 0, Int(silence.frameLength) * MemoryLayout<Float>.size)
  warmupRequest = request
  warmupTask = recognizer.recognitionTask(with: request) { _, _ in
    DispatchQueue.main.async {
      if !recognitionActive {
        warmupRequest = nil
        warmupTask = nil
      }
    }
  }
  request.append(silence)
  request.endAudio()
}

// Some Mac input devices expose a microphone array with three discrete channels.
// Speech can accept these buffers without ever producing a transcription.
func speechBuffer(_ input: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
  let channels = Int(input.format.channelCount)
  if channels == 1 { return input }
  guard let source = input.floatChannelData,
        let mono = AVAudioFormat(standardFormatWithSampleRate: input.format.sampleRate, channels: 1),
        let output = AVAudioPCMBuffer(pcmFormat: mono, frameCapacity: input.frameLength),
        let samples = output.floatChannelData?[0] else { return nil }
  output.frameLength = input.frameLength
  let stride = input.stride
  for frame in 0..<Int(input.frameLength) {
    var sum: Float = 0
    for channel in 0..<channels {
      sum += source[channel][frame * stride]
    }
    samples[frame] = sum / Float(channels)
  }
  return output
}

func startRecognition(language: String) {
  endRecognition()
  recognitionGeneration += 1
  let generation = recognitionGeneration
  recognitionActive = true
  if speechRecognizerLanguage != language {
    speechRecognizer = SFSpeechRecognizer(locale: Locale(identifier: language))
    speechRecognizerLanguage = language
  }
  guard let speechRecognizer, speechRecognizer.isAvailable else {
    fail("unavailable", "系统语音识别服务不可用。")
    return
  }

  func beginAfterAuthorization(_ authorization: SFSpeechRecognizerAuthorizationStatus) {
    guard recognitionActive && generation == recognitionGeneration else { return }
    guard authorization == .authorized else {
      let message = authorization == .denied
        ? "系统语音识别权限被拒绝，请在系统设置中允许 Moss 使用语音识别。"
        : "系统语音识别权限不可用。"
      fail("permission", message)
      return
    }
    DispatchQueue.main.async {
      guard recognitionActive && generation == recognitionGeneration else { return }
      let engine = AVAudioEngine()
      cancelWarmup()
      let request = SFSpeechAudioBufferRecognitionRequest()
      request.shouldReportPartialResults = true
      if speechRecognizer.supportsOnDeviceRecognition {
        request.requiresOnDeviceRecognition = true
      }
      let inputNode = engine.inputNode
      let format = inputNode.outputFormat(forBus: 0)
      guard format.channelCount > 0, format.sampleRate > 0 else {
        fail("audio", "没有可用的麦克风，请检查系统输入设备。")
        return
      }
      let startupTimeout = DispatchWorkItem {
        if generation == recognitionGeneration && audioEngine != nil {
          fail("audio", "未收到麦克风音频，请检查系统输入设备。")
        }
      }
      inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
        guard buffer.frameLength > 0 else { return }
        guard let audio = speechBuffer(buffer) else {
          DispatchQueue.main.async {
            if generation == recognitionGeneration { fail("audio", "无法处理麦克风音频，请检查输入设备。") }
          }
          return
        }
        request.append(audio)
        if !startupTimeout.isCancelled {
          startupTimeout.cancel()
          DispatchQueue.main.async {
            if generation == recognitionGeneration { writeEvent("ready") }
          }
        }
      }
      audioEngine = engine
      recognitionRequest = request
      recognitionTask = speechRecognizer.recognitionTask(with: request) { result, error in
        guard recognitionActive && generation == recognitionGeneration else { return }
        if let result {
          let text = result.bestTranscription.formattedString
          if !text.isEmpty { writeEvent(result.isFinal ? "final" : "interim", text: text) }
          if result.isFinal { endRecognition() }
        }
        if let error, recognitionActive {
          fail("recognition", error.localizedDescription)
        }
      }
      do {
        try engine.start()
        DispatchQueue.main.asyncAfter(deadline: .now() + 5, execute: startupTimeout)
      } catch {
        fail("audio", "无法访问麦克风，请在系统设置中允许 Moss 使用麦克风。")
      }
    }
  }

  let authorization = SFSpeechRecognizer.authorizationStatus()
  if authorization == .authorized {
    beginAfterAuthorization(authorization)
  } else {
    SFSpeechRecognizer.requestAuthorization(beginAfterAuthorization)
  }
}

writeEvent("helper-ready")
DispatchQueue.main.async {
  warmSpeech(language: Locale.current.identifier)
}

DispatchQueue.global(qos: .userInitiated).async {
  while let line = readLine(),
        let data = line.data(using: .utf8),
        let command = try? JSONDecoder().decode(Command.self, from: data) {
    DispatchQueue.main.async {
      if command.action == "start" {
        let language = command.language
          ?? ProcessInfo.processInfo.environment["MOSS_VOICE_LANGUAGE"]
          ?? "en-US"
        startRecognition(language: language)
      } else if command.action == "warm" {
        warmSpeech(language: command.language ?? Locale.current.identifier)
      } else if command.action == "stop" {
        if recognitionTask != nil {
          stopCapture()
        } else {
          endRecognition()
        }
      } else if command.action == "cancel" {
        endRecognition()
      } else if command.action == "quit" {
        endRecognition()
        exit(0)
      }
    }
  }
  DispatchQueue.main.async {
    endRecognition()
    exit(0)
  }
}

RunLoop.main.run()
