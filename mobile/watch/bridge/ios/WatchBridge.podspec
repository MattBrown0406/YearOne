Pod::Spec.new do |s|
  s.name           = 'WatchBridge'
  s.version        = '1.0.0'
  s.summary        = 'Year One: sends the day count to the Apple Watch app and receives check-ins from it'
  s.description    = 'A small WatchConnectivity bridge for the Year One Apple Watch app.'
  s.author         = 'Year One'
  s.homepage       = 'https://yearoneapp.com'
  s.license        = { :type => 'Proprietary' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'WatchConnectivity'
  s.source_files   = '**/*.{h,m,swift}'
end
