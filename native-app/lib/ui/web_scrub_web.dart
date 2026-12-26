// ignore_for_file: avoid_web_libraries_in_flutter, deprecated_member_use
import 'dart:html' as html;

/// Empties every text-editing element Flutter left in the page.
void scrubTextEditingElements() {
  final active = html.document.activeElement;
  final elements = html.document.querySelectorAll('flt-text-editing-host input, flt-text-editing-host textarea');
  for (final element in elements) {
    // The field the person is typing in right now is not ours to touch.
    if (identical(element, active)) continue;
    if (element is html.InputElement) element.value = '';
    if (element is html.TextAreaElement) element.value = '';
  }
}
