import AVFoundation
import Foundation

/// Only this page's two nodes and one PCM buffer. No media player, seek,
/// audio-session changes per hit, timer, JS status event or queued catch-up.
final class MonsterImpactAudio {
  private let queue = DispatchQueue(label: "com.burrow.monster-audio", qos: .userInteractive)
  private let lock = NSLock()
  private var token: String?
  private var ready = false
  private var pending: (token: String, at: TimeInterval)?
  private var drainScheduled = false
  // Audio graph is owned exclusively by queue, never the JS/UI thread.
  private var engine: AVAudioEngine?
  private var nodes: [AVAudioPlayerNode] = []
  private var buffer: AVAudioPCMBuffer?
  private var voice = 0
  private var configurationObserver: NSObjectProtocol?
  #if MONSTER_AUDIO_QA
  private var preparations = 0
  private var played = 0
  private var delays: [Double] = []
  private var playTimes: [Double] = []
  private var peaks: [[Double]] = []
  private var probing = false
  func stallForQA(_ milliseconds: Int) {
    queue.async { Thread.sleep(forTimeInterval: Double(max(0, min(500, milliseconds))) / 1000) }
  }
  func diagnostics(_ completion: @escaping ([String: Any]) -> Void) {
    queue.async {
      self.lock.lock(); let peaks = self.peaks; self.lock.unlock()
      completion(["preparations": self.preparations, "played": self.played, "queueDelayMs": self.delays, "playTimes": self.playTimes,
                  "renderPeaks": peaks, "running": self.engine?.isRunning ?? false, "nodes": self.nodes.count])
    }
  }
  func captureOutput(_ enabled: Bool) {
    queue.async {
      guard let graph = self.engine else { return }
      if self.probing { graph.mainMixerNode.removeTap(onBus: 0); self.probing = false }
      if !enabled { return }
      self.lock.lock(); self.peaks = []; self.peaks.reserveCapacity(4096); self.lock.unlock()
      graph.mainMixerNode.installTap(onBus: 0, bufferSize: 256, format: nil) { [weak self] buffer, _ in
        guard let self, let channel = buffer.floatChannelData?[0] else { return }
        var peak: Float = 0
        for n in 0..<Int(buffer.frameLength) { peak = max(peak, abs(channel[n])) }
        self.lock.lock()
        if self.peaks.count < 4096 { self.peaks.append([ProcessInfo.processInfo.systemUptime, Double(peak)]) }
        self.lock.unlock()
      }
      self.probing = true
    }
  }
  #endif

  func activate(_ value: String) {
    lock.lock(); token = value; ready = false; pending = nil; lock.unlock()
    queue.async { if self.current(value) { self.clearGraph() } }
  }

  private func current(_ value: String) -> Bool {
    lock.lock(); defer { lock.unlock() }; return token == value
  }
  private func inactive() -> Bool {
    lock.lock(); defer { lock.unlock() }; return token == nil
  }

  func prepare(_ uri: String, token value: String, completion: @escaping (Bool) -> Void) {
    queue.async {
      guard self.current(value) else { completion(false); return }
      self.clearGraph()
      do {
        guard let url = URL(string: uri), url.isFileURL, url.pathExtension.lowercased() == "wav" else {
          completion(false); return
        }
        let file = try AVAudioFile(forReading: url)
        let format = file.processingFormat
        guard file.length > 0, file.length <= 48000,
              format.channelCount == 1, format.sampleRate == 48000,
              let pcm = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(file.length)) else {
          completion(false); return
        }
        try file.read(into: pcm)
        guard self.current(value) else { completion(false); return }
        let graph = AVAudioEngine()
        self.engine = graph; self.buffer = pcm
        self.nodes = [AVAudioPlayerNode(), AVAudioPlayerNode()]
        for node in self.nodes {
          graph.attach(node); graph.connect(node, to: graph.mainMixerNode, format: format)
          node.volume = 0.7
        }
        // JS sets the existing ambient/mix policy once before preparing. Never
        // change category or deactivate the shared session: BGM owns itself.
        #if os(iOS)
        try AVAudioSession.sharedInstance().setActive(true)
        #endif
        graph.prepare(); try graph.start()
        self.configurationObserver = NotificationCenter.default.addObserver(
          forName: .AVAudioEngineConfigurationChange, object: graph, queue: nil
        ) { [weak self, weak graph] _ in
          self?.queue.async { [weak self, weak graph] in
            guard let self, let graph, self.engine === graph, self.current(value) else { return }
            // Route changes may stop an otherwise valid prepared engine. Reuse
            // the PCM/graph off the UI thread, without replaying an old hit.
            if !graph.isRunning { do { try self.restart(graph) } catch { self.stop(value) } }
          }
        }
        #if MONSTER_AUDIO_QA
        self.preparations += 1
        #endif
        self.lock.lock()
        let valid = self.token == value
        self.ready = valid
        self.lock.unlock()
        if !valid { self.clearGraph() }
        completion(valid)
      } catch {
        self.clearGraph(); completion(false)
      }
    }
  }

  /// Constant bounded mailbox. Newest hit replaces a pending one if the audio
  /// worker is delayed. A stale hit never plays after a load or interruption.
  func hit(_ value: String) -> Bool {
    lock.lock()
    guard token == value, ready else { lock.unlock(); return false }
    pending = (value, ProcessInfo.processInfo.systemUptime)
    let schedule = !drainScheduled
    drainScheduled = true
    lock.unlock()
    if schedule { queue.async { self.drain() } }
    return true
  }

  private func drain() {
    lock.lock()
    let request = pending; pending = nil; drainScheduled = false
    let valid = request != nil && token == request?.token && ready
    lock.unlock()
    guard valid, let request, ProcessInfo.processInfo.systemUptime - request.at < 0.05,
          let engine, let buffer, nodes.count == 2 else { return }
    // Another audio owner may deactivate the shared session after its last
    // short cue (notably when BGM is None). Recover the existing graph only
    // in this stopped-engine edge case, never on a normal running hit.
    if !engine.isRunning { do { try restart(engine) } catch { return } }
    guard ProcessInfo.processInfo.systemUptime - request.at < 0.05, current(request.token) else { return }
    // Graph operations can block the audio worker, never gesture/UI/JS. A
    // predecoded buffer is scheduled from zero, with no file IO or seek.
    nodes[voice].stop()
    voice = 1 - voice
    let next = nodes[voice]
    next.scheduleBuffer(buffer, at: nil, options: [])
    // Recheck cancellation after scheduling, before making anything audible.
    guard current(request.token), ProcessInfo.processInfo.systemUptime - request.at < 0.05 else { next.stop(); return }
    next.play()
    #if MONSTER_AUDIO_QA
    played += 1
    if delays.count < 1024 {
      let now = ProcessInfo.processInfo.systemUptime
      delays.append((now - request.at) * 1000); playTimes.append(now)
    }
    #endif
  }

  func stop(_ value: String? = nil) {
    lock.lock()
    guard value == nil || token == value else { lock.unlock(); return }
    token = nil; ready = false; pending = nil
    lock.unlock()
    queue.async { if self.inactive() { self.clearGraph() } }
  }

  private func restart(_ graph: AVAudioEngine) throws {
    nodes.forEach { $0.stop() }
    #if os(iOS)
    try AVAudioSession.sharedInstance().setActive(true)
    #endif
    try graph.start()
  }

  private func clearGraph() {
    if let observer = configurationObserver { NotificationCenter.default.removeObserver(observer); configurationObserver = nil }
    #if MONSTER_AUDIO_QA
    if probing { engine?.mainMixerNode.removeTap(onBus: 0); probing = false }
    #endif
    nodes.forEach { $0.stop() }; engine?.stop()
    nodes = []; buffer = nil; engine = nil; voice = 0
  }
}
