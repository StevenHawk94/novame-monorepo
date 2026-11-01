Pod::Spec.new do |s|
  s.name = 'CoinHaptics'
  s.version = '1.0.0'
  s.summary = 'Foreground fixed seven-impact coin sequence'
  s.author = 'Burrow'
  s.homepage = 'https://novame.app'
  s.license = { :type => 'MIT' }
  s.platforms = { :ios => '15.1' }
  s.source = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'UIKit'
  s.source_files = '**/*.swift'
end
