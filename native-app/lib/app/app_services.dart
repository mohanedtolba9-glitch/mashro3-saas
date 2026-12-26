/// Services the settings screen needs, bundled so it takes one parameter
/// instead of six.
library;

// ignore: deprecated_member_use
import 'package:flutter/foundation.dart';

import '../services/audio.dart';
import '../services/session.dart';

class AppServices {
  AppServices({required this.audio, required this.store, required this.surfaceOpacity, required this.onPinChanged});

  final AudioFeedback audio;
  final SessionStore store;
  final ValueNotifier<double> surfaceOpacity;
  final ValueChanged<String?> onPinChanged;
}
