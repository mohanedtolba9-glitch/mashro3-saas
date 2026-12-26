/// Voice and video support calls over WebRTC, using the same signalling the
/// previous app used: a call record on the support ticket, SDP exchanged through
/// it, and ICE candidates posted one by one.
library;

// ignore: deprecated_member_use
import 'dart:async';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';

import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../ui/tokens.dart';

class SupportCallDialog extends StatefulWidget {
  const SupportCallDialog({
    super.key,
    required this.ticketId,
    required this.l10n,
    required this.repository,
    required this.mediaType,
    this.incomingCallId,
  });

  final String ticketId;
  final L10n l10n;
  final AdminRepository repository;
  final String mediaType;
  final String? incomingCallId;

  @override
  State<SupportCallDialog> createState() => _SupportCallDialogState();
}

class _SupportCallDialogState extends State<SupportCallDialog> {
  static const _iceServers = {
    'iceServers': [
      {'urls': 'stun:stun.l.google.com:19302'},
    ],
  };

  RTCPeerConnection? _peer;
  MediaStream? _localStream;
  final _localRenderer = RTCVideoRenderer();
  final _remoteRenderer = RTCVideoRenderer();
  Timer? _poll;
  String? _callId;
  String _status = '';
  bool _starting = true;
  bool _connected = false;
  bool _muted = false;
  bool _cameraOff = false;
  bool _remoteSet = false;
  final Set<String> _seenCandidates = {};
  final List<RTCIceCandidate> _pendingRemote = [];
  final List<RTCIceCandidate> _pendingLocal = [];

  bool get _isVideo => widget.mediaType == 'video';

  String get _path => AdminChatEndpoints.call(widget.ticketId);

  @override
  void initState() {
    super.initState();
    _callId = widget.incomingCallId;
    _status = widget.l10n.t('call.preparing');
    _initialize();
  }

  @override
  void dispose() {
    _poll?.cancel();
    _localRenderer.dispose();
    _remoteRenderer.dispose();
    _peer?.close();
    _localStream?.getTracks().forEach((track) => track.stop());
    super.dispose();
  }

  Future<Map<String, dynamic>> _api(String path, {String method = 'GET', Map<String, dynamic>? body}) =>
      method == 'GET' ? widget.repository.get(path) : widget.repository.post(path, body: body);

  Future<void> _initialize() async {
    try {
      await _localRenderer.initialize();
      await _remoteRenderer.initialize();
      if (widget.incomingCallId != null) {
        final state = await _api(_path);
        final call = state['active_call'];
        if (call == null || call['id'] != widget.incomingCallId) {
          throw Exception(widget.l10n.t('call.gone'));
        }
        _status = widget.l10n.t(_isVideo ? 'call.incomingVideo' : 'call.incomingVoice');
      }
      final stream = await navigator.mediaDevices.getUserMedia({
        'audio': true,
        'video': _isVideo ? {'facingMode': 'user'} : false,
      });
      _localStream = stream;
      _localRenderer.srcObject = stream;

      final peer = await createPeerConnection(_iceServers);
      _peer = peer;
      for (final track in stream.getTracks()) {
        await peer.addTrack(track, stream);
      }
      peer.onIceCandidate = (candidate) {
        if (candidate.candidate == null) return;
        if (_callId == null) {
          _pendingLocal.add(candidate);
        } else {
          unawaited(_sendCandidate(candidate));
        }
      };
      peer.onTrack = (event) {
        if (event.streams.isNotEmpty && !_remoteSet) {
          _remoteRenderer.srcObject = event.streams.first;
          _remoteSet = true;
        }
      };
      peer.onConnectionState = (state) {
        if (!mounted) return;
        setState(() {
          _connected = state == RTCPeerConnectionState.RTCPeerConnectionStateConnected;
          _status = widget.l10n.t(
            _connected ? 'call.connected' : 'call.connecting',
          );
        });
      };

      if (widget.incomingCallId != null) {
        await _answer();
      } else {
        await _start();
      }
      _poll = Timer.periodic(const Duration(seconds: 2), (_) => _pollCall());
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _starting = false;
        _status = '${widget.l10n.t('call.failed')} ${error.toString().replaceFirst('Exception: ', '')}';
      });
    }
  }

  Future<void> _start() async {
    final peer = _peer!;
    final offer = await peer.createOffer();
    await peer.setLocalDescription(offer);
    final result = await _api(_path, method: 'POST', body: {
      'action': 'create',
      'media_type': widget.mediaType,
      'offer_sdp': offer.sdp,
    });
    _callId = (result['call_id'] ?? result['id'])?.toString();
    await _flushLocalCandidates();
    if (!mounted) return;
    setState(() {
      _starting = false;
      _status = widget.l10n.t('call.ringing');
    });
  }

  Future<void> _answer() async {
    final peer = _peer!;
    final state = await _api(_path);
    final call = state['active_call'];
    final offerSdp = call?['offer_sdp']?.toString();
    if (offerSdp == null) throw Exception(widget.l10n.t('call.gone'));
    await peer.setRemoteDescription(RTCSessionDescription(offerSdp, 'offer'));
    final answer = await peer.createAnswer();
    await peer.setLocalDescription(answer);
    await _api(_path, method: 'POST', body: {
      'action': 'answer',
      'call_id': _callId,
      'answer_sdp': answer.sdp,
    });
    await _flushLocalCandidates();
    await _flushRemoteCandidates();
    if (!mounted) return;
    setState(() {
      _starting = false;
      _status = widget.l10n.t('call.connecting');
    });
  }

  Future<void> _pollCall() async {
    final id = _callId;
    if (id == null || _connected) return;
    try {
      final state = await _api(_path);
      final call = state['active_call'];
      if (call == null) {
        if (mounted) setState(() => _status = widget.l10n.t('call.ended'));
        _poll?.cancel();
        return;
      }
      if (call['id'] != id) return;
      if (call['status'] == 'ended') {
        if (mounted) setState(() => _status = widget.l10n.t('call.ended'));
        _poll?.cancel();
        return;
      }
      final answer = call['answer_sdp']?.toString();
      if (answer != null && answer.isNotEmpty && _peer?.getRemoteDescription() == null) {
        await _peer?.setRemoteDescription(RTCSessionDescription(answer, 'answer'));
        await _flushRemoteCandidates();
      }
      for (final raw in (call['candidates'] as List? ?? const [])) {
        final map = Map<String, dynamic>.from(raw as Map);
        final key = '${map['candidate']}';
        if (_seenCandidates.contains(key)) continue;
        _seenCandidates.add(key);
        final candidate = RTCIceCandidate(
          map['candidate']?.toString(),
          map['sdpMid']?.toString(),
          (map['sdpMLineIndex'] as num?)?.toInt(),
        );
        if (_peer?.getRemoteDescription() == null) {
          _pendingRemote.add(candidate);
        } else {
          await _peer?.addCandidate(candidate);
        }
      }
    } catch (_) {
      // A poll failure is transient; the next tick retries.
    }
  }

  Future<void> _flushRemoteCandidates() async {
    for (final candidate in _pendingRemote) {
      await _peer?.addCandidate(candidate);
    }
    _pendingRemote.clear();
  }

  Future<void> _flushLocalCandidates() async {
    for (final candidate in _pendingLocal) {
      await _sendCandidate(candidate);
    }
    _pendingLocal.clear();
  }

  Future<void> _sendCandidate(RTCIceCandidate candidate) async {
    try {
      await _api(_path, method: 'POST', body: {
        'action': 'candidate',
        'call_id': _callId,
        'candidate': {
          'candidate': candidate.candidate,
          'sdpMid': candidate.sdpMid,
          'sdpMLineIndex': candidate.sdpMLineIndex,
        },
      });
    } catch (_) {
      // Losing one candidate only costs a connection path, not the call.
    }
  }

  void _toggleMic() {
    final track = _localStream?.getAudioTracks().firstOrNull;
    if (track == null) return;
    track.enabled = !track.enabled;
    setState(() => _muted = !track.enabled);
  }

  void _toggleCamera() {
    final track = _localStream?.getVideoTracks().firstOrNull;
    if (track == null) return;
    track.enabled = !track.enabled;
    setState(() => _cameraOff = !track.enabled);
  }

  Future<void> _hangup() async {
    _poll?.cancel();
    try {
      if (_callId != null) {
        await _api(_path, method: 'POST', body: {'action': 'end', 'call_id': _callId});
      }
    } catch (_) {}
    if (mounted) Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    return AlertDialog(
      title: Text(l10n.t(_isVideo ? 'call.videoTitle' : 'call.voiceTitle')),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 560),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AspectRatio(
              aspectRatio: 16 / 9,
              child: ClipRRect(
                borderRadius: Radii.controlR,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    Container(color: Colors.black, child: RTCVideoView(_remoteRenderer, objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitCover)),
                    if (_isVideo)
                      Positioned(
                        bottom: Space.sm,
                        right: Space.sm,
                        child: ClipRRect(
                          borderRadius: Radii.controlR,
                          child: SizedBox(
                            width: 110,
                            height: 70,
                            child: RTCVideoView(_localRenderer, mirror: true),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: Space.md),
            Text(_status, style: Type.caption),
            if (_starting) ...[
              const SizedBox(height: Space.sm),
              const LinearProgressIndicator(minHeight: 4),
            ],
            const SizedBox(height: Space.md),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                IconButton.filledTonal(
                  tooltip: l10n.t(_muted ? 'call.unmute' : 'call.mute'),
                  onPressed: _toggleMic,
                  icon: Icon(_muted ? Icons.mic_off : Icons.mic),
                ),
                if (_isVideo) ...[
                  const SizedBox(width: Space.sm),
                  IconButton.filledTonal(
                    tooltip: l10n.t(_cameraOff ? 'call.cameraOn' : 'call.cameraOff'),
                    onPressed: _toggleCamera,
                    icon: Icon(_cameraOff ? Icons.videocam_off : Icons.videocam),
                  ),
                ],
                const SizedBox(width: Space.md),
                FilledButton.icon(
                  style: FilledButton.styleFrom(
                    backgroundColor: StatusColors.danger,
                    foregroundColor: Colors.black,
                    minimumSize: const Size(0, Sizes.controlHeight),
                    shape: const RoundedRectangleBorder(borderRadius: Radii.controlR),
                  ),
                  onPressed: _hangup,
                  icon: const Icon(Icons.call_end),
                  label: Text(l10n.t('call.end')),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
