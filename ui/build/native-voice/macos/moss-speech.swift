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

func endRecognition() {
  if !recognitionActive { return }
  recognitionActive = false
  recognitionGeneration += 1
  audioEngine?.stop()
  audioEngine?.inputNode.removeTap(onBus: 0)
  recognitionRequest?.endAudio()
  recognitionTask?.cancel()
  audioEngine = nil
  recognitionRequest = nil
  recognitionTask = nil
  writeEvent("end")
}

func fail(_ code: String, _ message: String) {
  writeEvent("error", code: code, message: message)
  endRecognition()
}

func startRecognition(language: String) {
  endRecognition()
  recognitionGeneration += 1
  let generation = recognitionGeneration
  recognitionActive = true
  speechRecognizer = SFSpeechRecognizer(locale: Locale(identifier: language))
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
      let request = SFSpeechAudioBufferRecognitionRequest()
      request.shouldReportPartialResults = true
      if speechRecognizer.supportsOnDeviceRecognition {
        request.requiresOnDeviceRecognition = true
      }
      let inputNode = engine.inputNode
      let format = inputNode.outputFormat(forBus: 0)
      inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
        request.append(buffer)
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
        writeEvent("ready")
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
      } else if command.action == "stop" {
        recognitionRequest?.endAudio()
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
