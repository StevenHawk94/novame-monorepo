import UIKit

/** Fixed 900...1200ms timeline, reused Light generator, no audio or file IO. */
final class CoinHapticSequence {
  private var generator: UIImpactFeedbackGenerator?
  private var pending: [String: UUID] = [:]
  private var work: [String: DispatchSourceTimer] = [:]
  #if COIN_HAPTICS_QA
  var impacts: [Double] = []
  var durations: [Double] = []
  #endif
  func start(id: String, ageMs: Double) {
    guard ageMs.isFinite, ageMs >= 0, ageMs < 1200, pending[id] == nil,
      UIApplication.shared.applicationState == .active else { return }
    // An old sequence's final main-queue impact may land just after the next
    // visual round starts; never cancel it merely to start that next round.
    let token = UUID(), now = DispatchTime.now()
    pending[id] = token
    if generator == nil { generator = UIImpactFeedbackGenerator(style: .light) }
    generator?.prepare()
    var nextIndex = max(0, Int(ceil((ageMs - 900) / 50)))
    // Unlike asyncAfter's system coalescing, one short-lived strict timer
    // requests the 50ms cadence explicitly. It exists only through slot seven.
    let timer = DispatchSource.makeTimerSource(flags: .strict, queue: .main)
    timer.schedule(deadline: now + (Double(900 + nextIndex * 50) - ageMs) / 1000,
                   repeating: .milliseconds(50), leeway: .nanoseconds(0))
    timer.setEventHandler { [weak self] in
      guard let self, self.pending[id] == token else { return }
      let observed = DispatchTime.now().uptimeNanoseconds
      let age = ageMs + Double(observed - min(observed, now.uptimeNanoseconds)) / 1_000_000
      let nextDue = Double(900 + nextIndex * 50)
      if age < nextDue { // an early timer consumes nothing
        self.work[id]?.schedule(deadline: .now() + max(0.001, (nextDue - age) / 1000),
                                repeating: .milliseconds(50), leeway: .nanoseconds(0))
        return
      }
      let index = max(nextIndex, Int((age - 900) / 50))
      // A blocked native queue skips missed slots, never bursts to catch up.
      if index < 7 && UIApplication.shared.applicationState == .active {
        #if COIN_HAPTICS_QA
        self.impacts.append(ProcessInfo.processInfo.systemUptime * 1000)
        #endif
        self.generator?.impactOccurred()
        #if COIN_HAPTICS_QA
        self.durations.append(ProcessInfo.processInfo.systemUptime * 1000 - self.impacts.last!)
        #endif
      }
      nextIndex = index + 1
      if nextIndex >= 7 { self.pending.removeValue(forKey: id); self.work.removeValue(forKey: id)?.cancel() }
    }
    work[id] = timer; timer.resume()
  }
  func stop() {
    pending.removeAll()
    for timer in work.values { timer.cancel() }
    work.removeAll(); generator = nil
  }
}
