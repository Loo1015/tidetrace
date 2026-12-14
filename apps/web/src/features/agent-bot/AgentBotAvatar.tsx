import { useId } from 'react';

export interface AgentBotAvatarProps {
  readonly mini?: boolean;
  readonly mood?: 'normal' | 'happy';
  readonly className?: string;
}

/**
 * 纯声明式 SVG 竹蜻蜓球状陪伴精灵（B8.3）：
 * 通过 useId() 生成唯一渐变 ID 并以内联 style.fill 绑定，杜绝同页多实例 ID 碰撞。
 */
export function AgentBotAvatar({
  mini = false,
  mood = 'normal',
  className,
}: AgentBotAvatarProps) {
  const rawId = useId();
  const gradId = `tbot-grad-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const fullClass = ['tbot-svg', mini ? 'is-mini' : '', className ?? '']
    .filter(Boolean)
    .join(' ');

  return (
    <svg viewBox="0 0 64 64" className={fullClass} aria-hidden="true">
      <defs>
        <radialGradient id={gradId} cx="35%" cy="28%" r="72%">
          <stop offset="0%" stopColor="var(--bot-orb-top)" />
          <stop offset="56%" stopColor="var(--bot-orb-mid)" />
          <stop offset="100%" stopColor="var(--bot-orb-bot)" />
        </radialGradient>
      </defs>

      <circle className="tbot-halo-ring" cx="32" cy="38" r="22" />

      <g className="tbot-copter">
        <line
          className="tbot-stem"
          x1="32"
          y1="10"
          x2="32"
          y2="19"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <g className="tbot-rotor">
          <ellipse className="tbot-blade" cx="22" cy="10" rx="10" ry="2.6" />
          <ellipse className="tbot-blade" cx="42" cy="10" rx="10" ry="2.6" />
          <circle className="tbot-blade-hub" cx="32" cy="10" r="2.6" />
        </g>
      </g>

      <circle
        className="tbot-sphere"
        cx="32"
        cy="38"
        r="19"
        style={{ fill: `url(#${gradId})` }}
      />
      <ellipse
        className="tbot-glint"
        cx="25"
        cy="29"
        rx="5.2"
        ry="2.5"
        transform="rotate(-24 25 29)"
      />

      <g className="tbot-face">
        {mood === 'happy' ? (
          <>
            <path
              className="tbot-eye-arc"
              d="M22.5 37 Q25.5 33.5 28.5 37"
              fill="none"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            <path
              className="tbot-eye-arc"
              d="M35.5 37 Q38.5 33.5 41.5 37"
              fill="none"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          </>
        ) : (
          <>
            <circle className="tbot-eye" cx="25.5" cy="36.5" r="2.3" />
            <circle className="tbot-eye" cx="38.5" cy="36.5" r="2.3" />
          </>
        )}
        <ellipse className="tbot-blush" cx="21" cy="40.5" rx="2.6" ry="1.5" />
        <ellipse className="tbot-blush" cx="43" cy="40.5" rx="2.6" ry="1.5" />
        <path
          className="tbot-smile"
          d={mood === 'happy' ? 'M27.5 41.5 Q32 46.2 36.5 41.5' : 'M28.5 42 Q32 44.8 35.5 42'}
          fill="none"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
