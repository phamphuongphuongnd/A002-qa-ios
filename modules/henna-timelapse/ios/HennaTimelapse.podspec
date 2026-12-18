Pod::Spec.new do |s|
  s.name           = 'HennaTimelapse'
  s.version        = '0.1.0'
  s.summary        = 'Henna Trace timelapse: JPEG frames to silent H.264 MP4'
  s.description    = 'Henna Trace timelapse: JPEG frames to silent H.264 MP4 with AVAssetWriter'
  s.author         = ''
  s.homepage       = 'https://github.com/MA-Global-VN/P_hennatrace'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation', 'CoreVideo', 'CoreGraphics', 'ImageIO'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = '**/*.{h,m,swift}'
end
