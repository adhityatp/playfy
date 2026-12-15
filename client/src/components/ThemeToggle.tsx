import { useTheme, type ThemeMode } from "../store/theme";
import { MonitorIcon, MoonIcon, SunIcon } from "./Icons";

const LABEL: Record<ThemeMode, string> = {
  dark: "Tema gelap",
  light: "Tema terang",
  system: "Ikut sistem",
};

export function ThemeToggle({ compact = false }: { compact?: boolean }): React.ReactElement {
  const mode = useTheme((state) => state.mode);
  const cycle = useTheme((state) => state.cycle);
  const Icon = mode === "dark" ? MoonIcon : mode === "light" ? SunIcon : MonitorIcon;

  return (
    <button
      type="button"
      className={`theme-toggle${compact ? " theme-toggle-compact" : ""}`}
      onClick={cycle}
      title={`${LABEL[mode]} · klik untuk ganti`}
      aria-label={`Ganti tema (sekarang: ${LABEL[mode]})`}
    >
      <Icon size={compact ? 17 : 16} />
      {compact ? null : <span>{LABEL[mode]}</span>}
    </button>
  );
}
