import type { SVGProps } from "react";

export type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 18, children, ...rest }: IconProps & { children: React.ReactNode }): React.ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const PlayIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M8 5.2v13.6L19.2 12z" fill="currentColor" stroke="none" />
  </Svg>
);

export const PauseIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <rect x="7.2" y="5" width="3.4" height="14" rx="1" fill="currentColor" stroke="none" />
    <rect x="13.4" y="5" width="3.4" height="14" rx="1" fill="currentColor" stroke="none" />
  </Svg>
);

export const PrevIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M6 5h2v14H6z" fill="currentColor" stroke="none" />
    <path d="M9.6 12 20 5.2v13.6z" fill="currentColor" stroke="none" />
  </Svg>
);

export const NextIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M16 5h2v14h-2z" fill="currentColor" stroke="none" />
    <path d="M14.4 12 4 5.2v13.6z" fill="currentColor" stroke="none" />
  </Svg>
);

export const ShuffleIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M16 3h5v5" />
    <path d="M4 20 21 3" />
    <path d="M21 16v5h-5" />
    <path d="m15 15 6 6" />
    <path d="m4 4 5 5" />
  </Svg>
);

export const RepeatIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="m17 2 4 4-4 4" />
    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <path d="m7 22-4-4 4-4" />
    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
  </Svg>
);

export const RepeatOneIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="m17 2 4 4-4 4" />
    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <path d="m7 22-4-4 4-4" />
    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
    <path d="M11 10h1.4v5" />
  </Svg>
);

export const QueueIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M3 6h12" />
    <path d="M3 12h12" />
    <path d="M3 18h8" />
    <path d="M18 12v7.5a2 2 0 1 0 2 2" />
    <circle cx="17" cy="11" r="2.2" />
  </Svg>
);

export const VolumeIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M18 6a8.5 8.5 0 0 1 0 12" />
  </Svg>
);

export const VolumeMuteIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" />
    <path d="m16 9.5 5 5" />
    <path d="m21 9.5-5 5" />
  </Svg>
);

export const PlusIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </Svg>
);

export const CheckIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="m4.5 12.5 5 5 10-11" />
  </Svg>
);

export const HeartIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7.2 4.5 4.5 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" />
  </Svg>
);

export const SunIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <circle cx="12" cy="12" r="4.2" />
    <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
  </Svg>
);

export const MoonIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
  </Svg>
);

export const MonitorIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <rect x="3" y="4" width="18" height="12" rx="2" />
    <path d="M8 20h8M12 16v4" />
  </Svg>
);

export const ExpandIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M4 9V4h5" />
    <path d="M20 9V4h-5" />
    <path d="M4 15v5h5" />
    <path d="M20 15v5h-5" />
  </Svg>
);

export const CollapseIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M9 4v5H4" />
    <path d="M15 4v5h5" />
    <path d="M9 20v-5H4" />
    <path d="M15 20v-5h5" />
  </Svg>
);

export const SearchIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4.5 4.5" />
  </Svg>
);

export const TrashIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M4 7h16" />
    <path d="M9 7V4.5h6V7" />
    <path d="M6 7l1 13h10l1-13" />
    <path d="M10 11v6M14 11v6" />
  </Svg>
);

export const EditIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M4 20h4l10-10-4-4L4 16z" />
    <path d="m13.5 5.5 4 4" />
  </Svg>
);

export const UpIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="m6 15 6-6 6 6" />
  </Svg>
);

export const DownIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="m6 9 6 6 6-6" />
  </Svg>
);

export const CloseIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="m6 6 12 12M18 6 6 18" />
  </Svg>
);

export const DownloadIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M12 4v11" />
    <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
    <path d="M5 19h14" />
  </Svg>
);

export const MusicIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M9 18V6l10-2v12" />
    <circle cx="6.5" cy="18" r="2.5" />
    <circle cx="16.5" cy="16" r="2.5" />
  </Svg>
);

export const RefreshIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M20 11a8 8 0 1 0-2.6 6.1" />
    <path d="M20 5v6h-6" />
  </Svg>
);

export const ArrowLeftIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M19 12H5" />
    <path d="m11 6-6 6 6 6" />
  </Svg>
);

export const FolderIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2.5h6.5A2.5 2.5 0 0 1 21 10v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </Svg>
);

export const MicIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" />
    <path d="M12 18v3" />
  </Svg>
);

export const HomeIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="m4 11 8-7 8 7" />
    <path d="M6 10v9a1 1 0 0 0 1 1h3v-6h4v6h3a1 1 0 0 0 1-1v-9" />
  </Svg>
);

export const LibraryIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M4 5v14" />
    <path d="M9 5v14" />
    <path d="m14 5 5 13" />
  </Svg>
);

export const SettingsIcon = (props: IconProps): React.ReactElement => (
  <Svg {...props}>
    <path d="M4 7h9M17.5 7H20" />
    <path d="M4 17h3M11.5 17H20" />
    <circle cx="15.2" cy="7" r="2.2" />
    <circle cx="9.2" cy="17" r="2.2" />
  </Svg>
);
