/// Shared building blocks. Screens compose these; they never re-implement
/// spacing, card styling, button heights or empty states.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import 'brand.dart';
import 'tokens.dart';

/// Page shell: one header block (title, subtitle, actions) and one scrollable
/// body. Every screen uses this so headers sit at the same height and align.
class PageScaffold extends StatelessWidget {
  const PageScaffold({
    super.key,
    required this.title,
    this.subtitle,
    this.actions = const [],
    required this.child,
    this.onRefresh,
    this.maxWidth = Sizes.contentMaxWidth,
    this.padding = Space.page,
    this.fill = false,
  });

  final String title;
  final String? subtitle;
  final List<Widget> actions;
  final Widget child;
  final Future<void> Function()? onRefresh;
  final double maxWidth;
  final EdgeInsets padding;

  /// When true the body fills the window instead of scrolling as one page.
  /// Used by screens with their own panes (chats, assistant).
  final bool fill;

  @override
  Widget build(BuildContext context) {
    if (fill) {
      return Padding(
        padding: padding,
        child: Center(
          child: ConstrainedBox(
            constraints: BoxConstraints(maxWidth: maxWidth),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                PageHeader(title: title, subtitle: subtitle, actions: actions),
                const SizedBox(height: Space.lg),
                Expanded(child: child),
              ],
            ),
          ),
        ),
      );
    }
    final body = ListView(
      padding: padding,
      children: [
        Center(
          child: ConstrainedBox(
            constraints: BoxConstraints(maxWidth: maxWidth),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                PageHeader(title: title, subtitle: subtitle, actions: actions),
                const SizedBox(height: Space.lg),
                child,
              ],
            ),
          ),
        ),
      ],
    );
    return onRefresh == null ? body : RefreshIndicator(onRefresh: onRefresh!, child: body);
  }
}

/// Header block used by [PageScaffold]; also usable inside dialogs/sections.
class PageHeader extends StatelessWidget {
  const PageHeader({super.key, required this.title, this.subtitle, this.actions = const []});

  final String title;
  final String? subtitle;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) {
    final text = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(title, style: Type.display, textAlign: TextAlign.start),
        if (subtitle != null) ...[
          const SizedBox(height: Space.xs),
          Text(subtitle!, style: Type.caption.copyWith(color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.62))),
        ],
      ],
    );
    if (actions.isEmpty) return text;
    return LayoutBuilder(
      builder: (context, constraints) {
        // Keep actions on the same line as the title when there is room, and
        // drop them below it (wrapped, never clipped) when there is not.
        final tight = constraints.maxWidth < Breakpoints.narrow;
        if (tight) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [text, const SizedBox(height: Space.md), Wrap(spacing: Space.sm, runSpacing: Space.sm, children: actions)],
          );
        }
        return Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(child: text),
            const SizedBox(width: Space.md),
            Wrap(spacing: Space.sm, runSpacing: Space.sm, alignment: WrapAlignment.end, children: actions),
          ],
        );
      },
    );
  }
}

/// Section title with optional trailing actions and an optional description.
class SectionHeader extends StatelessWidget {
  const SectionHeader({super.key, required this.title, this.description, this.actions = const []});

  final String title;
  final String? description;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.62);
    return Padding(
      padding: const EdgeInsets.only(bottom: Space.md),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: Type.subtitle),
                if (description != null) ...[
                  const SizedBox(height: Space.xs),
                  Text(description!, style: Type.caption.copyWith(color: muted)),
                ],
              ],
            ),
          ),
          if (actions.isNotEmpty) ...[
            const SizedBox(width: Space.sm),
            Wrap(spacing: Space.sm, children: actions),
          ],
        ],
      ),
    );
  }
}

/// The one card style.
class AppCard extends StatelessWidget {
  const AppCard({
    super.key,
    required this.child,
    this.padding = Space.card,
    this.onTap,
    this.danger = false,
    this.header,
  });

  final Widget child;
  final EdgeInsets padding;
  final VoidCallback? onTap;
  final bool danger;
  final Widget? header;

  @override
  Widget build(BuildContext context) {
    final brand = Theme.of(context).extension<Brand>()!;
    final content = Padding(
      padding: padding,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (header != null) ...[header!, const SizedBox(height: Space.md)],
          child,
        ],
      ),
    );
    return Material(
      color: brand.panel,
      shape: RoundedRectangleBorder(
        borderRadius: Radii.cardR,
        side: BorderSide(color: danger ? StatusColors.danger.withValues(alpha: 0.45) : brand.hairline),
      ),
      clipBehavior: Clip.antiAlias,
      child: onTap == null ? content : InkWell(onTap: onTap, child: content),
    );
  }
}

/// A metric tile: label, value, optional hint. Fixed minimum height so a row of
/// tiles lines up even when one label wraps.
class StatTile extends StatelessWidget {
  const StatTile({
    super.key,
    required this.label,
    required this.value,
    this.hint,
    this.icon,
    this.tone,
    this.trailing,
  });

  final String label;
  final String value;
  final String? hint;
  final IconData? icon;
  final Color? tone;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final brand = Theme.of(context).extension<Brand>()!;
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.62);
    return AppCard(
      padding: const EdgeInsets.all(Space.md),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 84),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              children: [
                if (icon != null) ...[
                  Icon(icon, size: Sizes.iconSm, color: tone ?? brand.accent),
                  const SizedBox(width: Space.xs),
                ],
                Expanded(
                  child: Text(
                    label,
                    style: Type.label.copyWith(color: muted),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                if (trailing != null) trailing!,
              ],
            ),
            const SizedBox(height: Space.sm),
            Text(value, style: Type.metric.copyWith(color: tone), maxLines: 1, overflow: TextOverflow.ellipsis),
            if (hint != null) ...[
              const SizedBox(height: Space.xs),
              Text(hint!, style: Type.caption.copyWith(color: muted), maxLines: 1, overflow: TextOverflow.ellipsis),
            ],
          ],
        ),
      ),
    );
  }
}

/// Responsive grid of [StatTile]s: same widths, same gaps, wraps cleanly.
class StatGrid extends StatelessWidget {
  const StatGrid({super.key, required this.children, this.minTileWidth = 190});

  final List<Widget> children;
  final double minTileWidth;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final width = constraints.maxWidth;
        final columns = (width / minTileWidth).floor().clamp(1, 4);
        final gap = Space.md;
        final tileWidth = (width - gap * (columns - 1)) / columns;
        return Wrap(
          spacing: gap,
          runSpacing: gap,
          children: [for (final child in children) SizedBox(width: tileWidth, child: child)],
        );
      },
    );
  }
}

/// Empty state: one icon, one line, one hint. Used everywhere a list can be
/// empty so no screen ever shows a bare blank area.
class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.title, this.hint, this.icon = Icons.inbox_outlined, this.action});

  final String title;
  final String? hint;
  final IconData icon;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final brand = Theme.of(context).extension<Brand>()!;
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.55);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: Space.xl, horizontal: Space.lg),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 28, color: brand.accent.withValues(alpha: 0.7)),
          const SizedBox(height: Space.sm),
          Text(title, style: Type.bodyStrong, textAlign: TextAlign.center),
          if (hint != null) ...[
            const SizedBox(height: Space.xs),
            Text(hint!, style: Type.caption.copyWith(color: muted), textAlign: TextAlign.center),
          ],
          if (action != null) ...[const SizedBox(height: Space.md), action!],
        ],
      ),
    );
  }
}

/// Status pill: one shape, one type size, colour only by meaning.
class StatusPill extends StatelessWidget {
  const StatusPill({super.key, required this.label, required this.tone});

  final String label;
  final Color tone;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: Space.sm, vertical: 2),
      decoration: BoxDecoration(
        color: tone.withValues(alpha: 0.14),
        borderRadius: Radii.chipR,
        border: Border.all(color: tone.withValues(alpha: 0.38)),
      ),
      child: Text(label, style: Type.label.copyWith(color: tone), maxLines: 1, overflow: TextOverflow.ellipsis),
    );
  }
}

/// Primary action. One per row.
class PrimaryButton extends StatelessWidget {
  const PrimaryButton({super.key, required this.label, this.onPressed, this.icon});

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;

  @override
  Widget build(BuildContext context) => FilledButton(
    onPressed: onPressed,
    child: _buttonChild(label, icon),
  );
}

/// Secondary action.
class SecondaryButton extends StatelessWidget {
  const SecondaryButton({super.key, required this.label, this.onPressed, this.icon});

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;

  @override
  Widget build(BuildContext context) => OutlinedButton(
    onPressed: onPressed,
    child: _buttonChild(label, icon),
  );
}

/// Destructive action. Never sits flush against a primary action: it is either
/// behind a menu or in a separated, outlined-danger slot.
class DangerButton extends StatelessWidget {
  const DangerButton({super.key, required this.label, this.onPressed, this.icon});

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;

  @override
  Widget build(BuildContext context) => OutlinedButton(
    onPressed: onPressed,
    style: OutlinedButton.styleFrom(
      foregroundColor: StatusColors.danger,
      side: BorderSide(color: StatusColors.danger.withValues(alpha: 0.55)),
    ),
    child: _buttonChild(label, icon),
  );
}

Widget _buttonChild(String label, IconData? icon) {
  final text = Text(label, maxLines: 1, overflow: TextOverflow.ellipsis);
  if (icon == null) return text;
  return Row(
    mainAxisSize: MainAxisSize.min,
    children: [Icon(icon, size: Sizes.iconSm), const SizedBox(width: Space.sm), Flexible(child: text)],
  );
}

/// Label/value row used in detail panels. Value wraps instead of clipping.
class DetailRow extends StatelessWidget {
  const DetailRow({super.key, required this.label, required this.value, this.tone, this.icon});

  final String label;
  final String value;
  final Color? tone;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.62);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: Space.xs),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 150,
            child: Row(
              children: [
                if (icon != null) ...[Icon(icon, size: Sizes.iconSm, color: muted), const SizedBox(width: Space.xs)],
                Expanded(child: Text(label, style: Type.caption.copyWith(color: muted))),
              ],
            ),
          ),
          const SizedBox(width: Space.md),
          Expanded(child: Text(value, style: Type.body.copyWith(color: tone))),
        ],
      ),
    );
  }
}

/// A line of secondary facts (email, date, cycle) that keeps each part in its
/// own direction, so an Arabic date next to a Latin email never reorders.
class MetaRow extends StatelessWidget {
  const MetaRow({super.key, required this.parts, this.maxLines = 1});

  final List<String?> parts;
  final int maxLines;

  static final _latin = RegExp(r'^[\x00-\x7F\s@._+\-:/]+$');

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.6);
    final visible = parts.where((p) => p != null && p.trim().isNotEmpty).cast<String>().toList();
    if (visible.isEmpty) return const SizedBox.shrink();
    return Wrap(
      spacing: Space.xs,
      runSpacing: 2,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        for (var i = 0; i < visible.length; i++) ...[
          if (i > 0) Text('·', style: Type.caption.copyWith(color: muted)),
          if (_latin.hasMatch(visible[i]))
            Directionality(
              textDirection: TextDirection.ltr,
              child: Text(
                visible[i],
                style: Type.caption.copyWith(color: muted),
                maxLines: maxLines,
                overflow: TextOverflow.ellipsis,
              ),
            )
          else
            Text(
              visible[i],
              style: Type.caption.copyWith(color: muted),
              maxLines: maxLines,
              overflow: TextOverflow.ellipsis,
            ),
        ],
      ],
    );
  }
}

/// Busy / error placeholders so no screen shows a bare spinner in the middle of
/// the window.
class LoadingState extends StatelessWidget {
  const LoadingState({super.key, this.label});

  final String? label;

  @override
  Widget build(BuildContext context) => Center(
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4)),
        if (label != null) ...[const SizedBox(height: Space.md), Text(label!, style: Type.caption)],
      ],
    ),
  );
}

class ErrorState extends StatelessWidget {
  const ErrorState({super.key, required this.message, this.onRetry, this.retryLabel});

  final String message;
  final VoidCallback? onRetry;
  final String? retryLabel;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(Space.xl),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.error_outline, color: StatusColors.danger, size: 26),
          const SizedBox(height: Space.sm),
          Text(message, style: Type.body, textAlign: TextAlign.center),
          if (onRetry != null) ...[
            const SizedBox(height: Space.md),
            SecondaryButton(label: retryLabel ?? '', onPressed: onRetry),
          ],
        ],
      ),
    ),
  );
}

/// Destructive confirmation: states the consequence, keeps the safe action
/// first in reading order and the destructive one visually separated.
Future<bool> confirmDestructive(
  BuildContext context, {
  required String title,
  required String message,
  required String confirmLabel,
  required String cancelLabel,
  String? consequence,
}) async {
  final result = await showDialog<bool>(
    context: context,
    barrierDismissible: true,
    builder: (context) {
      return AlertDialog(
        title: Row(
          children: [
            const Icon(Icons.warning_amber_rounded, color: StatusColors.danger, size: 20),
            const SizedBox(width: Space.sm),
            Expanded(child: Text(title)),
          ],
        ),
        content: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(message, style: Type.body),
              if (consequence != null) ...[
                const SizedBox(height: Space.md),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(Space.md),
                  decoration: BoxDecoration(
                    color: StatusColors.danger.withValues(alpha: 0.10),
                    borderRadius: Radii.controlR,
                    border: Border.all(color: StatusColors.danger.withValues(alpha: 0.35)),
                  ),
                  child: Text(consequence, style: Type.caption.copyWith(color: StatusColors.danger)),
                ),
              ],
            ],
          ),
        ),
        actionsPadding: const EdgeInsets.fromLTRB(Space.lg, 0, Space.lg, Space.lg),
        actions: [
          SecondaryButton(label: cancelLabel, onPressed: () => Navigator.of(context).pop(false)),
          const SizedBox(width: Space.sm),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: StatusColors.danger,
              foregroundColor: Colors.black,
              minimumSize: const Size(0, Sizes.controlHeight),
              shape: const RoundedRectangleBorder(borderRadius: Radii.controlR),
            ),
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(confirmLabel),
          ),
        ],
      );
    },
  );
  return result ?? false;
}

/// A horizontally scrollable table that keeps columns aligned and never
/// overflows the window: header row and data rows share the same column widths.
class DataTableCard extends StatelessWidget {
  const DataTableCard({
    super.key,
    required this.columns,
    required this.rows,
    this.empty,
    this.minWidth = 640,
    this.onRowTap,
  });

  /// Column labels and their flex weights.
  final List<({String label, int flex, bool numeric})> columns;
  final List<List<Widget>> rows;
  final Widget? empty;
  final double minWidth;

  /// Makes the whole row one target: a row that opens something is clicked
  /// anywhere along it, not on one small cell inside it.
  final void Function(int index)? onRowTap;

  @override
  Widget build(BuildContext context) {
    final brand = Theme.of(context).extension<Brand>()!;
    if (rows.isEmpty) return empty ?? const SizedBox.shrink();
    return AppCard(
      padding: EdgeInsets.zero,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final width = constraints.maxWidth < minWidth ? minWidth : constraints.maxWidth;
          return SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: SizedBox(
              width: width,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Container(
                    color: brand.panelRaised,
                    padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.sm),
                    child: Row(children: _cells(context, columns.map((c) => Text(c.label, style: Type.label)).toList())),
                  ),
                  for (var i = 0; i < rows.length; i++)
                    Container(
                      decoration: BoxDecoration(
                        border: Border(top: BorderSide(color: brand.hairline)),
                      ),
                      child: onRowTap == null
                          ? Padding(
                              padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
                              child: Row(children: _cells(context, rows[i])),
                            )
                          : InkWell(
                              onTap: () => onRowTap!(i),
                              child: Padding(
                                padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
                                child: Row(children: _cells(context, rows[i])),
                              ),
                            ),
                    ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  List<Widget> _cells(BuildContext context, List<Widget> cells) => [
    for (var i = 0; i < cells.length; i++)
      Expanded(
        flex: i < columns.length ? columns[i].flex : 1,
        child: Padding(
          // A gap between cells keeps a numeric column from reading as part of
          // its neighbour's date.
          padding: EdgeInsetsDirectional.only(end: i == cells.length - 1 ? 0 : Space.md),
          child: Align(
            alignment: i < columns.length && columns[i].numeric
                ? AlignmentDirectional.centerEnd
                : AlignmentDirectional.centerStart,
            child: cells[i],
          ),
        ),
      ),
  ];
}
