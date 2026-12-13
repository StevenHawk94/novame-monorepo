Pod::Spec.new do |s|
  s.name = 'CoinStoreKit'
  s.version = '1.0.0'
  s.summary = 'Burrow coin pack presentation using the active iOS window'
  s.author = 'Burrow'
  s.homepage = 'https://novame.app'
  s.license = { :type => 'MIT' }
  s.platforms = { :ios => '15.1' }
  s.source = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'StoreKit', 'UIKit'
  s.source_files = '**/*.swift'
end
