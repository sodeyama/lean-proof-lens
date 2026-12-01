// lpl-duplex: リアルタイム会話の音の出入り口（macOS）。
// マイクの音を 16kHz・16bit・モノラルで取り出し、相手（Gemini Live）の声 24kHz・16bit・モノラルを鳴らす。
// macOS の音声処理（エコーキャンセル）を入れるので、スピーカーから出た相手の声をマイクで拾い直さない。
// 音は外に送らない（送るのは、これを使う側の Node）。
//
// 標準入力（1 行 1 JSON）
//   {"type":"play","pcm":"<base64>"}   鳴らす音（24kHz・16bit・モノラル）。届いた順に続けて鳴らす
//   {"type":"clear"}                   鳴らしている音と、まだ鳴らしていない音を全部捨てる（割り込まれたとき）
//   {"type":"mute","on":true|false}    マイクの音を出さない／出す
//   {"type":"quit"}                    終わる（標準入力が閉じても終わる）
// 標準出力（1 行 1 JSON）
//   {"type":"ready","device":"…","vp":true}   始めた（vp：エコーキャンセルが入ったか）
//   {"type":"audio","pcm":"<base64>"}         マイクの音（16kHz・16bit・モノラル、およそ 0.1 秒ごと）
//   {"type":"level","db":-32.1}               マイクの大きさ（およそ 0.1 秒ごと）
//   {"type":"drained"}                        鳴らす音が無くなった
//   {"type":"error","message":"…"}
import AVFoundation
import Foundation

let out = FileHandle.standardOutput
let outLock = NSLock()
func emit(_ obj: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: obj) else { return }
  outLock.lock()
  out.write(data)
  out.write("\n".data(using: .utf8)!)
  outLock.unlock()
}
func fail(_ message: String) -> Never {
  emit(["type": "error", "message": message])
  exit(1)
}

// ---- マイクの許可
let sem = DispatchSemaphore(value: 0)
var granted = false
AVCaptureDevice.requestAccess(for: .audio) { ok in granted = ok; sem.signal() }
sem.wait()
if !granted { fail("マイクの使用が許可されていません（システム設定 › プライバシーとセキュリティ › マイク で、使っている端末アプリを許可してください）") }

let engine = AVAudioEngine()
// 出力の側を先に作ってから音声処理を入れる（逆の順だと出力の初期化に失敗する。-10875）
_ = engine.outputNode
_ = engine.mainMixerNode
let input = engine.inputNode
var vp = true
if ProcessInfo.processInfo.environment["LPL_DUPLEX_NO_VP"] == nil { do { try input.setVoiceProcessingEnabled(true) } catch { vp = false } } else { vp = false }

// ---- 鳴らす側
let player = AVAudioPlayerNode()
engine.attach(player)
let playFormat = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 24000, channels: 1, interleaved: false)!
engine.connect(player, to: engine.mainMixerNode, format: playFormat)
var pending = 0
var generation = 0
let playQueue = DispatchQueue(label: "play")

func play(_ b64: String) {
  guard let data = Data(base64Encoded: b64), data.count >= 2 else { return }
  let n = data.count / 2
  guard let buf = AVAudioPCMBuffer(pcmFormat: playFormat, frameCapacity: AVAudioFrameCount(n)) else { return }
  buf.frameLength = AVAudioFrameCount(n)
  let dst = buf.floatChannelData![0]
  data.withUnsafeBytes { (raw: UnsafeRawBufferPointer) in
    let src = raw.bindMemory(to: Int16.self)
    for i in 0..<n { dst[i] = Float(Int16(littleEndian: src[i])) / 32768.0 }
  }
  playQueue.sync { pending += 1 }
  let gen = playQueue.sync { generation }
  player.scheduleBuffer(buf) {
    playQueue.async {
      guard gen == generation else { return }
      pending -= 1
      if pending == 0 { emit(["type": "drained"]) }
    }
  }
  if !player.isPlaying { player.play() }
}

func clear() {
  playQueue.sync { generation += 1; pending = 0 }
  player.stop()
  player.play()
}

// ---- マイクの側：16kHz・16bit・モノラルにして 0.1 秒ごとに出す
let inFormat = input.outputFormat(forBus: 0)
let target = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: true)!
// 音声処理を入れると入力が複数チャンネルになることがある。先頭のチャンネルだけをモノラルにしてから変換する
let mono = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: inFormat.sampleRate, channels: 1, interleaved: false)!
guard let conv = AVAudioConverter(from: mono, to: target) else { fail("音の形を変換できません（\(inFormat)）") }
var muted = false
var acc = Data()
let chunkBytes = 3200 // 0.1 秒

input.installTap(onBus: 0, bufferSize: AVAudioFrameCount(inFormat.sampleRate / 10), format: inFormat) { buf, _ in
  let frames = Int(buf.frameLength)
  guard frames > 0, let ch = buf.floatChannelData, let m = AVAudioPCMBuffer(pcmFormat: mono, frameCapacity: buf.frameLength) else { return }
  m.frameLength = buf.frameLength
  let dst = m.floatChannelData![0]
  var sum: Float = 0
  for i in 0..<frames {
    let v = ch[0][i]
    dst[i] = v
    sum += v * v
  }
  let rms = sqrt(sum / Float(frames))
  emit(["type": "level", "db": Double(20 * log10(max(rms, 1e-7)))])
  if muted { return }
  let cap = AVAudioFrameCount(Double(frames) * 16000 / inFormat.sampleRate + 64)
  guard let o = AVAudioPCMBuffer(pcmFormat: target, frameCapacity: cap) else { return }
  var given = false
  var err: NSError?
  conv.convert(to: o, error: &err) { _, status in
    if given { status.pointee = .noDataNow; return nil }
    given = true
    status.pointee = .haveData
    return m
  }
  guard err == nil, o.frameLength > 0, let p = o.int16ChannelData else { return }
  acc.append(Data(bytes: p[0], count: Int(o.frameLength) * 2))
  while acc.count >= chunkBytes {
    emit(["type": "audio", "pcm": acc.prefix(chunkBytes).base64EncodedString()])
    acc.removeFirst(chunkBytes)
  }
}

engine.prepare()
do { try engine.start() } catch { fail("音の入出力を始められません: \(error.localizedDescription)") }
player.play()
emit(["type": "ready", "device": AVCaptureDevice.default(for: .audio)?.localizedName ?? "?", "vp": vp])

// ---- 標準入力の指示
DispatchQueue.global().async {
  while let line = readLine(strippingNewline: true) {
    guard let d = line.data(using: .utf8), let obj = try? JSONSerialization.jsonObject(with: d) as? [String: Any], let type = obj["type"] as? String else { continue }
    switch type {
    case "play": if let pcm = obj["pcm"] as? String { play(pcm) }
    case "clear": clear()
    case "mute": muted = (obj["on"] as? Bool) ?? true
    case "quit": engine.stop(); exit(0)
    default: break
    }
  }
  engine.stop()
  exit(0)
}
RunLoop.main.run()
