import ExpoModulesCore
import AVFoundation

public class MonsterAudioModule: Module {
  private let audio = MonsterImpactAudio()
  private var interruption: NSObjectProtocol?
  public func definition() -> ModuleDefinition {
    Name("MonsterAudio")
    OnCreate {
      self.interruption = NotificationCenter.default.addObserver(
        forName: AVAudioSession.interruptionNotification, object: nil, queue: nil
      ) { [weak self] note in
        if (note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt) == AVAudioSession.InterruptionType.began.rawValue {
          self?.audio.stop()
        }
      }
    }
    Function("activate") { (token: String) in self.audio.activate(token) }
    AsyncFunction("prepare") { (uri: String, token: String, promise: Promise) in
      self.audio.prepare(uri, token: token) { promise.resolve($0) }
    }
    Function("hit") { (token: String) -> Bool in self.audio.hit(token) }
    Function("stop") { (token: String) in self.audio.stop(token) }
    #if MONSTER_AUDIO_QA
    Function("stallForQA") { (milliseconds: Int) in self.audio.stallForQA(milliseconds) }
    Function("captureOutput") { (enabled: Bool) in self.audio.captureOutput(enabled) }
    AsyncFunction("diagnostics") { (promise: Promise) in self.audio.diagnostics { promise.resolve($0) } }
    #endif
    OnAppEntersBackground { self.audio.stop() }
    OnDestroy {
      if let observer = self.interruption { NotificationCenter.default.removeObserver(observer) }
      self.interruption = nil; self.audio.stop()
    }
  }
}
