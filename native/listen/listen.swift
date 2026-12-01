// lpl-listen: macOS の端末内音声認識（Speech の SpeechAnalyzer / SpeechTranscriber）で、
// マイク（またはファイル）の音声を文字にし、途中経過を JSON の行で標準出力に流す。
// 音声は外部に送らない（端末内のモデルだけを使う。モデルが無ければ OS の仕組みで取得する）。
//
//   lpl-listen [--locale ja-JP] [--hint 和集合 --hint 補集合 …] [--file in.wav] [--check]
//
// 出力（1 行 1 JSON）
//   {"type":"ready"}                         録音を始めた
//   {"type":"partial","text":"…"}            まだ変わりうる途中の文字（直前の partial を置き換える）
//   {"type":"final","text":"…"}              確定した文字（前の final に続けて足す）
//   {"type":"level","db":-32.1}              入力の大きさ（おおよそ 0.1 秒ごと）
//   {"type":"done"} / {"type":"error","message":"…"}
// 標準入力に改行か EOF が来たら、録音を止めて残りを確定させてから done を出して終わる。
import AVFoundation
import Foundation
import Speech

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

func level(_ buffer: AVAudioPCMBuffer) -> Double {
  guard let ch = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return -120 }
  var sum: Float = 0
  for i in 0..<Int(buffer.frameLength) { sum += ch[i] * ch[i] }
  let rms = sqrt(sum / Float(buffer.frameLength))
  return rms > 0 ? Double(20 * log10(rms)) : -120
}

@main
struct Listen {
  static func main() async {
    let args = parseArgs()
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
    } else {
      // マイク：標準入力に改行か EOF が来るまで
      let engine = AVAudioEngine()
      let input = engine.inputNode
      let inFormat = input.outputFormat(forBus: 0)
      if inFormat.sampleRate == 0 { fail("マイクが使えません（許可がないか、入力デバイスがありません）") }
      var lastLevel = Date.distantPast
      input.installTap(onBus: 0, bufferSize: 2048, format: inFormat) { buf, _ in
        if Date().timeIntervalSince(lastLevel) > 0.1 {
          lastLevel = Date()
          emit(["type": "level", "db": (level(buf) * 10).rounded() / 10])
        }
        if let c = conv.convert(buf) { cont.yield(AnalyzerInput(buffer: c)) }
      }
      do {
        engine.prepare()
        try engine.start()
      } catch {
        fail("録音を始められません（マイクの許可を確かめてください）: \(error.localizedDescription)")
      }
      emit(["type": "ready"])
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
    emit(["type": "done"])
  }
}
