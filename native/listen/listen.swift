// lpl-listen: macOS の端末内音声認識（Speech の SpeechAnalyzer / SpeechTranscriber）で、
// マイク（またはファイル）の音声を文字にし、途中経過を JSON の行で標準出力に流す。
// 音声は外部に送らない（端末内のモデルだけを使う。モデルが無ければ OS の仕組みで取得する）。
//
//   lpl-listen [--locale ja-JP] [--hint 和集合 --hint 補集合 …] [--device 名前の一部] [--file in.wav] [--check] [--list-devices]
//
// 出力（1 行 1 JSON）
//   {"type":"ready"}                         録音を始めた
//   {"type":"partial","text":"…"}            まだ変わりうる途中の文字（直前の partial を置き換える）
//   {"type":"final","text":"…"}              確定した文字（前の final に続けて足す）
//   {"type":"level","db":-32.1}              入力の大きさ（おおよそ 0.1 秒ごと）
//   {"type":"ready","device":"…"}            録音を始めた（使っているマイク）
//   {"type":"done","maxDb":-31.2,"device":"…"} / {"type":"error","message":"…"}
// 標準入力に改行か EOF が来たら、録音を止めて残りを確定させてから done を出して終わる。
import AVFoundation
import AudioToolbox
import CoreAudio
import Foundation
import Speech

// ---- 入力デバイス（CoreAudio）

func deviceName(_ id: AudioDeviceID) -> String {
  var addr = AudioObjectPropertyAddress(mSelector: kAudioObjectPropertyName, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
  var name: Unmanaged<CFString>?
  var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
  guard AudioObjectGetPropertyData(id, &addr, 0, nil, &size, &name) == noErr, let n = name else { return "?" }
  return n.takeRetainedValue() as String
}

func inputChannels(_ id: AudioDeviceID) -> Int {
  var addr = AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyStreamConfiguration, mScope: kAudioObjectPropertyScopeInput, mElement: kAudioObjectPropertyElementMain)
  var size: UInt32 = 0
  guard AudioObjectGetPropertyDataSize(id, &addr, 0, nil, &size) == noErr, size > 0 else { return 0 }
  let raw = UnsafeMutableRawPointer.allocate(byteCount: Int(size), alignment: 16)
  defer { raw.deallocate() }
  guard AudioObjectGetPropertyData(id, &addr, 0, nil, &size, raw) == noErr else { return 0 }
  let list = UnsafeMutableAudioBufferListPointer(raw.assumingMemoryBound(to: AudioBufferList.self))
  return list.reduce(0) { $0 + Int($1.mNumberChannels) }
}

func inputDevices() -> [(id: AudioDeviceID, name: String)] {
  var addr = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDevices, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
  var size: UInt32 = 0
  guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size) == noErr else { return [] }
  var ids = [AudioDeviceID](repeating: 0, count: Int(size) / MemoryLayout<AudioDeviceID>.size)
  guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &ids) == noErr else { return [] }
  return ids.filter { inputChannels($0) > 0 }.map { ($0, deviceName($0)) }
}

func defaultInputDevice() -> AudioDeviceID? {
  var addr = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDefaultInputDevice, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
  var id = AudioDeviceID(0)
  var size = UInt32(MemoryLayout<AudioDeviceID>.size)
  return AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &id) == noErr ? id : nil
}

func emit(_ obj: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: obj), var line = String(data: data, encoding: .utf8) else { return }
  line += "\n"
  FileHandle.standardOutput.write(line.data(using: .utf8)!)
}

func fail(_ message: String) -> Never {
  emit(["type": "error", "message": message])
  exit(1)
}

struct Args {
  var locale = "ja-JP"
  var hints: [String] = []
  var file: String?
  var check = false
  var device: String?
  var listDevices = false
}

func parseArgs() -> Args {
  var a = Args()
  var it = CommandLine.arguments.dropFirst().makeIterator()
  while let x = it.next() {
    switch x {
    case "--locale": a.locale = it.next() ?? a.locale
    case "--hint": if let h = it.next() { a.hints.append(h) }
    case "--file": a.file = it.next()
    case "--check": a.check = true
    case "--device": a.device = it.next()
    case "--list-devices": a.listDevices = true
    default: fail("知らない引数: \(x)")
    }
  }
  return a
}

/// 音声のバッファを解析用の形式に変換する
final class Converter {
  let target: AVAudioFormat
  private var converter: AVAudioConverter?
  init(target: AVAudioFormat) { self.target = target }
  func convert(_ buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
    if buffer.format == target { return buffer }
    if converter == nil || converter!.inputFormat != buffer.format {
      converter = AVAudioConverter(from: buffer.format, to: target)
    }
    guard let converter else { return nil }
    let ratio = target.sampleRate / buffer.format.sampleRate
    let cap = AVAudioFrameCount(Double(buffer.frameLength) * ratio + 1024)
    guard let out = AVAudioPCMBuffer(pcmFormat: target, frameCapacity: cap) else { return nil }
    var consumed = false
    var error: NSError?
    converter.convert(to: out, error: &error) { _, status in
      if consumed { status.pointee = .noDataNow; return nil }
      consumed = true
      status.pointee = .haveData
      return buffer
    }
    return error == nil ? out : nil
  }
}

/** Float32 でも Int16 でも、入力の大きさ（RMS の dB）を返す */
func levelAny(_ buffer: AVAudioPCMBuffer) -> Double {
  if buffer.floatChannelData != nil { return level(buffer) }
  guard let ch = buffer.int16ChannelData?[0], buffer.frameLength > 0 else { return -120 }
  var sum: Double = 0
  for i in 0..<Int(buffer.frameLength) { let v = Double(ch[i]) / 32768; sum += v * v }
  let rms = (sum / Double(buffer.frameLength)).squareRoot()
  return rms > 0 ? 20 * log10(rms) : -120
}

func level(_ buffer: AVAudioPCMBuffer) -> Double {
  guard let ch = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return -120 }
  var sum: Float = 0
  for i in 0..<Int(buffer.frameLength) { sum += ch[i] * ch[i] }
  let rms = sqrt(sum / Float(buffer.frameLength))
  return rms > 0 ? Double(20 * log10(rms)) : -120
}

nonisolated(unsafe) var maxDb: Double = -120
nonisolated(unsafe) var deviceUsed = ""
nonisolated(unsafe) var bufferCount = 0
nonisolated(unsafe) var lastLevelAt = Date.distantPast
nonisolated(unsafe) var dumpFile: AVAudioFile?

/** AVCaptureAudioDataOutput の CMSampleBuffer を AVAudioPCMBuffer にして渡す */
final class CaptureDelegate: NSObject, AVCaptureAudioDataOutputSampleBufferDelegate {
  var debugFirst = true
  let format: AVAudioFormat
  let onBuffer: (AVAudioPCMBuffer) -> Void
  init(format: AVAudioFormat, onBuffer: @escaping (AVAudioPCMBuffer) -> Void) {
    self.format = format
    self.onBuffer = onBuffer
  }
  func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
    if debugFirst, ProcessInfo.processInfo.environment["LPL_LISTEN_DEBUG"] != nil, let fd = CMSampleBufferGetFormatDescription(sampleBuffer), let asbd = CMAudioFormatDescriptionGetStreamBasicDescription(fd)?.pointee {
      debugFirst = false
      FileHandle.standardError.write("asbd rate=\(asbd.mSampleRate) ch=\(asbd.mChannelsPerFrame) bits=\(asbd.mBitsPerChannel) flags=\(asbd.mFormatFlags) bpf=\(asbd.mBytesPerFrame) frames=\(CMSampleBufferGetNumSamples(sampleBuffer))\n".data(using: .utf8)!)
    }
    let frames = AVAudioFrameCount(CMSampleBufferGetNumSamples(sampleBuffer))
    guard frames > 0, let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else { return }
    buf.frameLength = frames
    let st = CMSampleBufferCopyPCMDataIntoAudioBufferList(sampleBuffer, at: 0, frameCount: Int32(frames), into: buf.mutableAudioBufferList)
    if st == noErr { onBuffer(buf) }
  }
}

@main
struct Listen {
  static func main() async {
    let args = parseArgs()
    if args.listDevices {
      let def = defaultInputDevice()
      for d in inputDevices() { emit(["type": "device", "name": d.name, "default": d.id == def]) }
      return
    }
    guard let locale = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: args.locale)) else {
      fail("この Mac の音声認識は \(args.locale) に対応していません")
    }
    let transcriber = SpeechTranscriber(locale: locale, transcriptionOptions: [], reportingOptions: [.volatileResults, .fastResults], attributeOptions: [])
    let modules: [any SpeechModule] = [transcriber]
    do {
      if let req = try await AssetInventory.assetInstallationRequest(supporting: modules) {
        emit(["type": "installing"])
        try await req.downloadAndInstall()
      }
    } catch {
      fail("音声認識のモデルを用意できません: \(error.localizedDescription)")
    }
    if args.check {
      emit(["type": "ok", "locale": locale.identifier])
      return
    }
    guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: modules) else {
      fail("音声の形式を決められません")
    }
    let context = AnalysisContext()
    if !args.hints.isEmpty { context.contextualStrings[.general] = args.hints }

    let (stream, cont) = AsyncStream<AnalyzerInput>.makeStream()
    let analyzer = SpeechAnalyzer(modules: modules, options: .init(priority: .userInitiated, modelRetention: .processLifetime))
    do {
      try await analyzer.setContext(context)
      try await analyzer.prepareToAnalyze(in: format)
    } catch {
      fail("音声認識を始められません: \(error.localizedDescription)")
    }

    let results = Task {
      do {
        for try await r in transcriber.results {
          emit(["type": r.isFinal ? "final" : "partial", "text": String(r.text.characters)])
        }
      } catch {
        emit(["type": "error", "message": "認識に失敗: \(error.localizedDescription)"])
      }
    }
    do {
      try await analyzer.start(inputSequence: stream)
    } catch {
      fail("音声認識を始められません: \(error.localizedDescription)")
    }
    let conv = Converter(target: format)
    // 試験用：音声認識に渡す音をそのまま WAV に書く（LPL_LISTEN_DUMP=パス。既定では書かない）
    if let path = ProcessInfo.processInfo.environment["LPL_LISTEN_DUMP"] {
      dumpFile = try? AVAudioFile(forWriting: URL(fileURLWithPath: path), settings: format.settings, commonFormat: format.commonFormat, interleaved: format.isInterleaved)
    }

    if let path = args.file {
      // ファイル：全部流して終わる（試験用）
      do {
        let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
        while file.framePosition < file.length {
          guard let buf = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: 4096) else { break }
          try file.read(into: buf)
          if buf.frameLength == 0 { break }
          if let c = conv.convert(buf) { cont.yield(AnalyzerInput(buffer: c)) }
        }
      } catch {
        fail("ファイルを読めません: \(error.localizedDescription)")
      }
      cont.finish()
    } else if let want = args.device, !want.isEmpty {
      // マイクを名前で選ぶ：AVCaptureSession で録る（ffmpeg と同じ仕組み。AVAudioEngine の切り替えは不安定だった）
      let devices = AVCaptureDevice.DiscoverySession(deviceTypes: [.microphone], mediaType: .audio, position: .unspecified).devices
      guard let dev = devices.first(where: { $0.localizedName.localizedCaseInsensitiveContains(want) }) else {
        fail("「\(want)」を含む名前のマイクがありません（候補: \(devices.map { $0.localizedName }.joined(separator: "、"))）")
      }
      let session = AVCaptureSession()
      let output = AVCaptureAudioDataOutput()
      // 音声認識が求める形式（例 16kHz・Int16・モノラル）でそのまま受け取る。
      // 細切れ（512 フレーム）を自前で変換すると音が劣化し、認識できなくなった（ffmpeg の録音は認識できた）
      output.audioSettings = format.settings
      let delegate = CaptureDelegate(format: format) { buf in
        try? dumpFile?.write(from: buf)
        cont.yield(AnalyzerInput(buffer: buf))
        let db = levelAny(buf)
        bufferCount += 1
        if db > maxDb { maxDb = db }
        if Date().timeIntervalSince(lastLevelAt) > 0.1 {
          lastLevelAt = Date()
          emit(["type": "level", "db": (db * 10).rounded() / 10])
        }
      }
      do {
        let input = try AVCaptureDeviceInput(device: dev)
        guard session.canAddInput(input), session.canAddOutput(output) else { fail("マイク「\(dev.localizedName)」を使えません") }
        session.addInput(input)
        session.addOutput(output)
      } catch {
        fail("マイク「\(dev.localizedName)」を開けません（マイクの許可を確かめてください）: \(error.localizedDescription)")
      }
      output.setSampleBufferDelegate(delegate, queue: DispatchQueue(label: "lpl-listen.capture"))
      session.startRunning()
      emit(["type": "ready", "device": dev.localizedName])
      deviceUsed = dev.localizedName
      await Task.detached {
        _ = readLine(strippingNewline: true)
      }.value
      session.stopRunning()
      withExtendedLifetime(delegate) {}
      cont.finish()
    } else {
      // 既定のマイク：AVAudioEngine で、標準入力に改行か EOF が来るまで
      let engine = AVAudioEngine()
      let input = engine.inputNode
      let usedDevice = defaultInputDevice().map(deviceName) ?? "既定の入力"
      let inFormat = input.outputFormat(forBus: 0)
      if inFormat.sampleRate == 0 { fail("マイクが使えません（許可がないか、入力デバイスがありません）") }
      input.installTap(onBus: 0, bufferSize: 2048, format: inFormat) { buf, _ in
        let db = level(buf)
        bufferCount += 1
        if db > maxDb { maxDb = db }
        if Date().timeIntervalSince(lastLevelAt) > 0.1 {
          lastLevelAt = Date()
          emit(["type": "level", "db": (db * 10).rounded() / 10])
        }
        if let c = conv.convert(buf) { cont.yield(AnalyzerInput(buffer: c)) }
      }
      do {
        engine.prepare()
        try engine.start()
      } catch {
        fail("録音を始められません（マイクの許可を確かめてください）: \(error.localizedDescription)")
      }
      emit(["type": "ready", "device": usedDevice])
      deviceUsed = usedDevice
      await Task.detached {
        _ = readLine(strippingNewline: true)
      }.value
      input.removeTap(onBus: 0)
      engine.stop()
      cont.finish()
    }
    do {
      try await analyzer.finalizeAndFinishThroughEndOfInput()
    } catch {
      emit(["type": "error", "message": "確定に失敗: \(error.localizedDescription)"])
    }
    await results.value
    emit(["type": "done", "maxDb": (maxDb * 10).rounded() / 10, "device": deviceUsed, "buffers": bufferCount])
  }
}
