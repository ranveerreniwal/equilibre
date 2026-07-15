Pod::Spec.new do |s|
  s.name           = 'ExpoPlacesSearch'
  s.version        = '1.0.0'
  s.summary        = 'Native Apple MapKit (MKLocalSearch) place search'
  s.description    = 'Native Apple MapKit (MKLocalSearch) place search for Equilibre — finds named places, not just addresses.'
  s.author         = 'Equilibre'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '13.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
