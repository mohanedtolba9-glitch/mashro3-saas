/// Clears what a browser keeps after a text field is gone.
///
/// On the web every editable field owns an `<input>` element that Flutter parks
/// in `flt-text-editing-host`. Disposing the field does not remove that element,
/// and it keeps the text that was typed into it - including the password on the
/// sign-in screen. A browser reports those inputs, value and all, to the
/// accessibility tree, so a screen reader or any extension that reads page
/// semantics can lift the value off the console after sign-in.
///
/// Emptying them once the screen that owned them is gone closes that: the value
/// no longer exists anywhere the page can be read. A field that is still on
/// screen and focused is skipped, so typing is never interrupted. Native builds
/// have no such element and compile the empty stub.
library;

export 'web_scrub_stub.dart' if (dart.library.html) 'web_scrub_web.dart';
