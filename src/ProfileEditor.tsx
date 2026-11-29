import { Check, Waves, Wind, X } from 'lucide-react';
import type { ActiveStyle, Style } from './types';

export const profileNames: Record<Style, string> = {
  surf: 'Surf',
  mellow: 'Surf',
  powerful: 'Surf',
  freeride: 'Windsurf',
  wave: 'Wave sailing',
};

const activities = [
  { style: 'surf', label: 'Surf', Icon: Waves },
  { style: 'freeride', label: 'Windsurf', Icon: Wind },
] as const;

export function ProfileEditor({ style, choose, close }: {
  style: ActiveStyle;
  choose: (style: ActiveStyle) => void;
  close: () => void;
}) {
  return (
    <aside className="index profile-editor" aria-label="Riding activity">
      <header>
        <h2>What are you riding?</h2>
        <button aria-label="Close riding profile" onClick={close}><X size={18} /></button>
      </header>
      <div className="activity-switch" role="group" aria-label="Activity">
        {activities.map(({ style: value, label, Icon }) => (
          <button key={value} type="button" aria-pressed={value === 'surf' ? style === 'surf' : style !== 'surf'}
            onClick={() => { if (value === 'surf' || style === 'surf') choose(value); }}>
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>
      {style !== 'surf' && (
        <div className="profile-group" role="group" aria-label="Windsurf style">
          {(['freeride', 'wave'] as const).map((value) => (
            <button key={value} type="button" className="profile-option" aria-pressed={style === value}
              onClick={() => choose(value)}>
              <span><strong>{value === 'freeride' ? 'Freeride' : 'Wave sailing'}</strong></span>
              {value === style && <Check size={16} />}
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}
