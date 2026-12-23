import * as React from 'react';

export const MIN_CONVERSATION_WIDTH = 360;
export const MIN_PRESENTATION_WIDTH = 320;

const MIN_RESPONSIVE_CONVERSATION_WIDTH = 320;
const MAX_RESPONSIVE_CONVERSATION_WIDTH = 440;
const MIN_RESPONSIVE_PRESENTATION_WIDTH = 280;
const MAX_RESPONSIVE_PRESENTATION_WIDTH = 360;

function getResponsiveMinimums(availableWidth: number) {
  if (availableWidth <= 0) {
    return { conversation: MIN_CONVERSATION_WIDTH, presentation: MIN_PRESENTATION_WIDTH };
  }
  return {
    conversation: Math.round(Math.min(MAX_RESPONSIVE_CONVERSATION_WIDTH, Math.max(MIN_RESPONSIVE_CONVERSATION_WIDTH, availableWidth * 0.28))),
    presentation: Math.round(Math.min(MAX_RESPONSIVE_PRESENTATION_WIDTH, Math.max(MIN_RESPONSIVE_PRESENTATION_WIDTH, availableWidth * 0.22))),
  };
}

export type SessionPanelLayout = {
  rightWidth: number;
  rightCollapsed: boolean;
  rightExpanded: boolean;
};

export function useSessionPanelLayout({ enabled, singlePane = false, layout, onChange }: {
  enabled: boolean;
  singlePane?: boolean;
  layout: SessionPanelLayout;
  onChange: (patch: Partial<SessionPanelLayout>) => void;
}) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = React.useState(0);
  const [activeTab, selectTab] = React.useState<'conversation' | 'presentation'>('presentation');

  React.useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = () => setAvailableWidth(container.getBoundingClientRect().width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const minimums = getResponsiveMinimums(availableWidth);
  const maxSplitWidth = Math.max(minimums.presentation, availableWidth - minimums.conversation);
  const splitRightWidth = Math.max(minimums.presentation, Math.min(maxSplitWidth, layout.rightWidth));
  const tabbed = enabled && !layout.rightCollapsed && (singlePane || layout.rightExpanded
    || (availableWidth > 0 && availableWidth - splitRightWidth < minimums.conversation));
  const conversationHidden = tabbed && activeTab === 'presentation';
  const presentationHidden = !enabled || layout.rightCollapsed || (tabbed && activeTab === 'conversation');
  const rightWidth = presentationHidden ? 0 : tabbed ? availableWidth : splitRightWidth;

  const restoreSplit = () => {
    onChange({
      rightExpanded: false,
      rightWidth: Math.max(minimums.presentation, Math.min(layout.rightWidth, availableWidth - minimums.conversation)),
      // A narrow window cannot fit both panes. Keep the conversation reachable.
      rightCollapsed: availableWidth < minimums.conversation + minimums.presentation,
    });
    selectTab('conversation');
  };

  const beginResize = () => {
    const startWidth = rightWidth;
    const maxWidth = maxSplitWidth;
    const startsCollapsed = layout.rightCollapsed || startWidth === 0;
    return (delta: number) => {
      if (startsCollapsed) {
        if (delta >= 0) return;
        const requestedWidth = -delta;
        if (requestedWidth > maxWidth) {
          onChange({ rightCollapsed: false, rightExpanded: true });
          selectTab('presentation');
          return;
        }
        const nextWidth = Math.min(maxWidth, Math.max(minimums.presentation, requestedWidth));
        onChange({ rightCollapsed: false, rightExpanded: false, rightWidth: nextWidth });
        selectTab('presentation');
        return;
      }
      const requestedWidth = startWidth - delta;
      if (delta < 0 && requestedWidth > maxWidth) {
        onChange({ rightCollapsed: false, rightExpanded: true });
        selectTab('presentation');
        return;
      }
      const nextWidth = Math.max(minimums.presentation, Math.min(maxWidth, requestedWidth));
      const expanded = availableWidth - nextWidth < minimums.conversation;
      // Preserve the last split width so restoring the split is predictable.
      onChange(expanded ? { rightExpanded: true } : { rightExpanded: false, rightWidth: nextWidth });
      selectTab('presentation');
    };
  };

  return { containerRef, tabbed, activeTab, selectTab, conversationHidden, presentationHidden, rightWidth, restoreSplit, beginResize };
}
