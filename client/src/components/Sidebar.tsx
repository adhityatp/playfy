import { NavLink } from "react-router-dom";
import type { AuthState } from "../../../shared/types";
import { ThemeToggle } from "./ThemeToggle";
import { FolderIcon, HomeIcon, LibraryIcon, MicIcon, SearchIcon, SettingsIcon } from "./Icons";

const links = [
  { to: "/", label: "Home", icon: HomeIcon, end: true },
  { to: "/library", label: "Library", icon: LibraryIcon },
  { to: "/artists", label: "Artis", icon: MicIcon },
  { to: "/groups", label: "Grup", icon: FolderIcon },
  { to: "/search", label: "Cari", icon: SearchIcon },
  { to: "/admin", label: "Admin", icon: SettingsIcon },
];

export function Sidebar({ auth }: { auth: AuthState }): React.ReactElement {
  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark">▶</span>
        <div>
          <div className="brand-name">Playfy</div>
          <div className="brand-sub">YouTube → MP3</div>
        </div>
        <div className="brand-theme">
          <ThemeToggle compact />
        </div>
      </div>

      <nav className="nav" aria-label="Navigasi utama">
        {links.map((link) => {
          const Icon = link.icon;
          return (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) => `nav-link${isActive ? " is-active" : ""}`}
            >
              <span className="nav-icon" aria-hidden="true">
                <Icon size={18} />
              </span>
              <span>{link.label}</span>
              {link.to === "/admin" && auth.authenticated ? (
                <span className="nav-badge" title="Login sebagai admin">
                  ●
                </span>
              ) : null}
            </NavLink>
          );
        })}
      </nav>

      <div className="sidebar-foot">
        <div className="muted small">LAN · :3010</div>
        <div className="muted small">
          {auth.authenticated ? `admin: ${auth.user}` : "belum login"}
        </div>
        <div className="sidebar-theme">
          <ThemeToggle />
        </div>
      </div>
    </aside>
  );
}
