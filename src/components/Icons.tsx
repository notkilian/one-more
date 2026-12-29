import type { SVGProps } from 'react';

type IconProps = Omit<SVGProps<SVGSVGElement>, 'children' | 'strokeWidth'> & { size?: number; strokeWidth?: number };

function Svg({ size = 24, strokeWidth = 1.8, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    />
  );
}

export function HomeIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M3.5 10.5 12 3.8l8.5 6.7" />
      <path d="M5.5 9.2v10.3h13V9.2" />
      <path d="M9.7 19.5v-5.8h4.6v5.8" />
    </Svg>
  );
}

export function FriendsIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.2 19.2c.4-3.1 2.7-5 5.8-5s5.4 1.9 5.8 5" />
      <path d="M16.2 5.2a3 3 0 0 1 0 5.8" />
      <path d="M17.4 14.4c2 .5 3.3 2.1 3.6 4.4" />
    </Svg>
  );
}

export function FlagIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6 21V4" />
      <path d="M6 4.5h11.5l-2.2 4 2.2 4H6" />
    </Svg>
  );
}

export function UserIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.8 20c.5-3.7 3.3-6 7.2-6s6.7 2.3 7.2 6" />
    </Svg>
  );
}

export function CameraIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="3" y="6.5" width="12.5" height="11" rx="2.4" />
      <path d="m15.5 10.4 4.2-2.6a.6.6 0 0 1 .9.5v7.4a.6.6 0 0 1-.9.5l-4.2-2.6" />
    </Svg>
  );
}

export function CameraSwitchIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 9V7.5A2.5 2.5 0 0 1 6.5 5h7" />
      <path d="m11 2.6 2.7 2.4L11 7.4" />
      <path d="M20 15v1.5a2.5 2.5 0 0 1-2.5 2.5h-7" />
      <path d="m13 21.4-2.7-2.4 2.7-2.4" />
    </Svg>
  );
}

export function BellIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6.2 16.8V11a5.8 5.8 0 0 1 11.6 0v5.8l1.4 1.8H4.8l1.4-1.8Z" />
      <path d="M10 20.4a2.2 2.2 0 0 0 4 0" />
    </Svg>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.2" />
      <path d="M15.5 8.5V6.7a2.2 2.2 0 0 0-2.2-2.2H6.7a2.2 2.2 0 0 0-2.2 2.2v6.6a2.2 2.2 0 0 0 2.2 2.2h1.8" />
    </Svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m4.5 12.8 4.7 4.7L19.5 6.8" />
    </Svg>
  );
}

export function DownloadIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 3.5v11.8" />
      <path d="m7.8 11.4 4.2 4.2 4.2-4.2" />
      <path d="M4.5 19.8h15" />
    </Svg>
  );
}

export function LogoutIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M10 4.2H6.2a2 2 0 0 0-2 2v11.6a2 2 0 0 0 2 2H10" />
      <path d="M14.8 8.2 18.6 12l-3.8 3.8" />
      <path d="M18.4 12H9.2" />
    </Svg>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="10.8" cy="10.8" r="6.3" />
      <path d="m15.6 15.6 4.6 4.6" />
    </Svg>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  );
}

export function XIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m6 6 12 12M18 6 6 18" />
    </Svg>
  );
}

export function ArrowLeftIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M19 12H5" />
      <path d="m11 6-6 6 6 6" />
    </Svg>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </Svg>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="4.8" y="10.4" width="14.4" height="10.2" rx="2.2" />
      <path d="M8.2 10.4V7.8a3.8 3.8 0 0 1 7.6 0v2.6" />
      <path d="M12 14.4v2.4" />
    </Svg>
  );
}

export function ShieldIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 3.2 19 6v5.7c0 4.2-2.8 7.5-7 9.1-4.2-1.6-7-4.9-7-9.1V6l7-2.8Z" />
      <path d="m9 12 2.1 2.1L15.2 10" />
    </Svg>
  );
}

export function PauseIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M8.5 5.5v13M15.5 5.5v13" />
    </Svg>
  );
}

export function PlayIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M8 5.2v13.6L19 12 8 5.2Z" />
    </Svg>
  );
}

export function SoundOnIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 9.5h3.4L12 5.6v12.8l-4.6-3.9H4v-5Z" />
      <path d="M15.6 9.2a4 4 0 0 1 0 5.6" />
      <path d="M18.2 6.6a7.6 7.6 0 0 1 0 10.8" />
    </Svg>
  );
}

export function SoundOffIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 9.5h3.4L12 5.6v12.8l-4.6-3.9H4v-5Z" />
      <path d="m16 9.5 5 5M21 9.5l-5 5" />
    </Svg>
  );
}

export function WifiOffIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M3 3l18 18" />
      <path d="M8.6 15.6a5 5 0 0 1 6.8 0" />
      <path d="M5.4 12.4a9.6 9.6 0 0 1 3-1.9" />
      <path d="M12.2 10.5a9.6 9.6 0 0 1 6.4 1.9" />
      <path d="M2.5 9.2a14 14 0 0 1 5-3.1" />
      <path d="M11 6.1a14 14 0 0 1 10.5 3.1" />
      <circle cx="12" cy="19" r="0.9" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4.5 7h15" />
      <path d="M9.5 7V4.8h5V7" />
      <path d="M6.6 7l.8 12.2h9.2L17.4 7" />
    </Svg>
  );
}

export function SparkIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 2.8 14.3 9l6.2 2.3-6.2 2.3L12 19.8l-2.3-6.2L3.5 11.3 9.7 9 12 2.8Z" />
    </Svg>
  );
}
