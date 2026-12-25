import { cn } from '@/lib/utils';

type SettingsToggleProps = {
  id?: string;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
};

export function SettingsToggle({ id, label, checked, disabled, onCheckedChange }: SettingsToggleProps) {
  return (
    <label className={cn(
      'relative inline-flex h-6 w-11 shrink-0 items-center',
      disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer',
    )}>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className="peer sr-only"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onCheckedChange(event.target.checked)}
      />
      <span
        aria-hidden="true"
        className="h-full w-full rounded-full bg-[#71847a] transition-colors after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:bg-[#15803d] peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-[#22c55e]"
      />
    </label>
  );
}
