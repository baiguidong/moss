import { ListFilter } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ResourceTooltip } from '@/components/resource-tooltip';

export function ResourcePickerButton({ label = '选择资源', selectedCount, details, disabled, onClick }: {
  label?: string;
  selectedCount: number;
  details?: (string | undefined)[];
  disabled?: boolean;
  onClick: () => void;
}) {
  return <ResourceTooltip title={label} details={details}>
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="composer-picker-trigger composer-control h-7 shrink-0 rounded-full border-border/70 bg-muted/35 px-2.5 text-xs text-muted-foreground hover:bg-muted/60 hover:text-foreground"
      onClick={onClick}
      disabled={disabled}
      aria-label={selectedCount > 0 ? `${label}，已选 ${selectedCount} 项` : label}
    >
      <ListFilter className="h-3.5 w-3.5" />
      <span className="composer-control-label">选择资源</span>
      {selectedCount > 0 ? (
        <span className="composer-control-count flex h-4 min-w-4 items-center justify-center rounded-full bg-primary/15 px-1 text-[10px] font-medium text-primary">
          {selectedCount}
        </span>
      ) : null}
    </Button>
  </ResourceTooltip>;
}
