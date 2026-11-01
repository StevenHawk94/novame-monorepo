import ExpoModulesCore
import UIKit

public class CoinHapticsModule: Module {
  private let sequence = CoinHapticSequence()
  public func definition() -> ModuleDefinition {
    Name("CoinHaptics")
    AsyncFunction("start") { (id: String, ageMs: Double) in self.sequence.start(id: id, ageMs: ageMs) }.runOnQueue(.main)
    AsyncFunction("stop") { self.sequence.stop() }.runOnQueue(.main)
    #if COIN_HAPTICS_QA
    AsyncFunction("diagnostics") { self.sequence.impacts }.runOnQueue(.main)
    AsyncFunction("durations") { self.sequence.durations }.runOnQueue(.main)
    #endif
    OnAppEntersBackground { DispatchQueue.main.async { self.sequence.stop() } }
    OnDestroy { DispatchQueue.main.async { self.sequence.stop() } }
  }
}
