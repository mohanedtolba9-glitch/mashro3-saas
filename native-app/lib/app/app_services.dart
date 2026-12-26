/// Services the settings screen needs, bundled so it takes one parameter
/// instead of six.
library;

// ignore: deprecated_member_use
import 'package:flutter/foundation.dart';

import '../services/audio.dart';
import '../services/session.dart';
import '../ui/backdrop.dart';

class AppServices {
  AppServices({
    required this.audio,
    required this.store,
    required this.surfaceOpacity,
    required this.onPinChanged,
    BackdropController? backdrop,
    ValueNotifier<int>? emblem,
  }) : backdrop = backdrop ?? BackdropController(),
       emblem = emblem ?? ValueNotifier<int>(0);

  final AudioFeedback audio;
  final SessionStore store;
  final ValueNotifier<double> surfaceOpacity;
  final ValueChanged<String?> onPinChanged;

  /// Backdrop effects the appearance screen drives.
  final BackdropController backdrop;

  /// Which emblem sits next to the app name.
  final ValueNotifier<int> emblem;
}
