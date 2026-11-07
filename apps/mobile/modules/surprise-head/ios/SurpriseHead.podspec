Pod::Spec.new do |s|
  s.name = 'SurpriseHead'
  s.version = '1.0.0'
  s.summary = 'Surprise-only on-device still selfie head cutout'
  s.author = 'Burrow'
  s.homepage = 'https://novame.app'
  s.license = { :type => 'MIT' }
  s.platforms = { :ios => '15.1' }
  s.source = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'MediaPipeTasksVision', '0.10.21'
  s.frameworks = 'UIKit', 'CoreGraphics'
  s.source_files = '**/*.swift'
  s.resource_bundles = { 'SurpriseHeadModels' => ['Models/*.tflite', 'Models/*.task'] }
end
