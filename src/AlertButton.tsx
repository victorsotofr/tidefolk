import { Bell, BellRing } from 'lucide-react';

export function AlertButton({ name, active, disabled, toggle }: { name: string; active: boolean; disabled?: boolean; toggle: () => void }) {
  const Icon = active ? BellRing : Bell;
  return (
    <button type="button" className="spot-alert" aria-label={'Condition alerts for ' + name}
      aria-pressed={active} disabled={disabled} title={active ? 'Turn alerts off' : 'Turn alerts on'} onClick={toggle}>
      <Icon size={18} />
    </button>
  );
}
