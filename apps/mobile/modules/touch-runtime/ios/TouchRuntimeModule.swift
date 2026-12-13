import ExpoModulesCore
import CoreHaptics
import UIKit
import os

public class TouchRuntimeModule: Module {
  private let liveHaptics = LiveTouchHaptics()

  public func definition() -> ModuleDefinition {
    Name("TouchRuntime")
    AsyncFunction("prepareLiveHaptics") { self.liveHaptics.prepare() }.runOnQueue(.main)
    AsyncFunction("playLiveHaptic") { (scope: Int, action: String, requestedAt: Double) in
      guard let cue = LiveTouchCue(rawValue: action) else { return }
      self.liveHaptics.play(scope: scope, cue: cue, requestedAt: requestedAt)
    }.runOnQueue(.main)
    AsyncFunction("stopLiveHaptics") { (scope: Int) in self.liveHaptics.stop(scope: scope) }.runOnQueue(.main)
    OnAppEntersBackground { DispatchQueue.main.async { self.liveHaptics.releaseEngine() } }
    OnDestroy { DispatchQueue.main.async { self.liveHaptics.releaseEngine() } }
    AsyncFunction("capabilities") { () -> [String: Any] in
      // This is an advisory process budget, not a promise of allocation success.
      return ["availableBytes": Double(os_proc_available_memory()),
              "lowMemory": false,
              "hasVibrator": CHHapticEngine.capabilitiesForHardware().supportsHaptics,
              "systemHaptics": "unknown"]
    }
  }
}

enum LiveTouchCue: String {
  case tap, holdTap, rub, squeeze, bonk

  var fallback: UIImpactFeedbackGenerator.FeedbackStyle {
    switch self {
    case .tap: return .medium
    case .holdTap, .rub: return .light
    case .squeeze, .bonk: return .soft
    }
  }

  func pattern() throws -> CHHapticPattern? {
    switch self {
    case .tap:
      return nil
    case .holdTap:
      return try CHHapticPattern(events: [Self.pulse(0.50, 0, at: 0)], parameters: [])
    case .bonk:
      return try CHHapticPattern(events: [
        Self.pulse(0.78, 0.75, at: 0),
        Self.pulse(0.65, 0.32, at: 0.085),
      ], parameters: [])
    case .rub:
      return try Self.sustained(0.36, 0.25, duration: 0.120, envelope: [
        (0, 0), (0.025, 1), (0.0525, 0.72), (0.080, 1), (0.120, 0), (0.121, 1),
      ])
    case .squeeze:
      return try Self.sustained(0.55, 0.15, duration: 0.180, envelope: [
        (0, 0), (0.060, 1), (0.095, 1), (0.180, 0), (0.181, 1),
      ], accent: Self.pulse(0.15, 0.30, at: 0.185))
    }
  }

  private static func parameters(_ intensity: Float, _ sharpness: Float) -> [CHHapticEventParameter] {
    [.init(parameterID: .hapticIntensity, value: intensity), .init(parameterID: .hapticSharpness, value: sharpness)]
  }

  private static func pulse(_ intensity: Float, _ sharpness: Float, at: TimeInterval) -> CHHapticEvent {
    .init(eventType: .hapticTransient, parameters: parameters(intensity, sharpness), relativeTime: at)
  }

  private static func sustained(
    _ intensity: Float, _ sharpness: Float, duration: TimeInterval,
    envelope: [(TimeInterval, Float)], accent: CHHapticEvent? = nil
  ) throws -> CHHapticPattern {
    var events = [CHHapticEvent(
      eventType: .hapticContinuous, parameters: parameters(intensity, sharpness),
      relativeTime: 0, duration: duration
    )]
    if let accent { events.append(accent) }
    let curve = CHHapticParameterCurve(
      parameterID: .hapticIntensityControl,
      controlPoints: envelope.map { .init(relativeTime: $0.0, value: $0.1) },
      relativeTime: 0
    )
    return try CHHapticPattern(events: events, parameterCurves: [curve])
  }
}

// All state is confined to the main queue. Engine startup uses Core Haptics'
// asynchronous start, and only one Touch Note pattern can be live at a time.
final class LiveTouchHaptics {
  private var engine: CHHapticEngine?
  private var engineReady = false
  private var player: CHHapticPatternPlayer?
  private var owner: Int?
  private var patterns: [LiveTouchCue: CHHapticPattern] = [:]
  private lazy var medium = UIImpactFeedbackGenerator(style: .medium)
  private lazy var light = UIImpactFeedbackGenerator(style: .light)
  private lazy var soft = UIImpactFeedbackGenerator(style: .soft)

  func prepare() {
    guard UIApplication.shared.applicationState == .active,
      CHHapticEngine.capabilitiesForHardware().supportsHaptics else { return }
    medium.prepare()
    guard engine == nil else { return }
    do {
      let next = try CHHapticEngine()
      next.playsHapticsOnly = true
      next.isAutoShutdownEnabled = true
      let reset: () -> Void = { [weak self, weak next] in
        DispatchQueue.main.async {
          guard let self, let next, self.engine === next else { return }
          self.releaseEngine()
        }
      }
      next.resetHandler = reset
      next.stoppedHandler = { _ in reset() }
      engine = next
      next.start { [weak self, weak next] error in
        DispatchQueue.main.async {
          guard let self, let next, self.engine === next else { return }
          if error == nil { self.engineReady = true }
          else { self.releaseEngine() }
        }
      }
    } catch {
      releaseEngine()
    }
  }

  func play(scope: Int, cue: LiveTouchCue, requestedAt: Double) {
    let age = Date().timeIntervalSince1970 * 1_000 - requestedAt
    guard age.isFinite, age >= 0, age <= 180,
      UIApplication.shared.applicationState == .active,
      CHHapticEngine.capabilitiesForHardware().supportsHaptics else { return }

    stop()
    owner = scope
    if cue != .tap, let engine, engineReady {
      do {
        let pattern: CHHapticPattern?
        if let cached = patterns[cue] { pattern = cached }
        else {
          pattern = try cue.pattern()
          patterns[cue] = pattern
        }
        if let pattern {
          let next = try engine.makePlayer(with: pattern)
          try next.start(atTime: CHHapticTimeImmediate)
          player = next
          return
        }
      } catch {
        releaseEngine()
      }
    }

    let fallback = cue.fallback
    let generator = fallback == .medium ? medium : fallback == .light ? light : soft
    generator.impactOccurred()
    if cue == .tap { medium.prepare() }
    else { prepare() }
  }

  func stop(scope: Int? = nil) {
    guard scope == nil || scope == owner else { return }
    if let player { try? player.stop(atTime: CHHapticTimeImmediate) }
    player = nil
    owner = nil
  }

  func releaseEngine() {
    stop()
    let previous = engine
    engine = nil
    engineReady = false
    previous?.stop(completionHandler: nil)
  }
}
