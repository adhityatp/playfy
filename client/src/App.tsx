import { useEffect } from "react";
import { Route, Routes } from "react-router-dom";
import { Sidebar } from "./components/Sidebar";
import { Toaster } from "./components/Toaster";
import { PlayerHost } from "./components/PlayerHost";
import { NowPlayingBar } from "./components/NowPlayingBar";
import { useAuth } from "./hooks/useAuth";
import { Admin } from "./pages/Admin";
import { ArtistDetail } from "./pages/ArtistDetail";
import { Artists } from "./pages/Artists";
import { GroupDetail } from "./pages/GroupDetail";
import { Groups } from "./pages/Groups";
import { Home } from "./pages/Home";
import { Library } from "./pages/Library";
import { Placeholder } from "./pages/Placeholder";
import { Search } from "./pages/Search";
import { applyTheme, useTheme } from "./store/theme";

export default function App(): React.ReactElement {
  const auth = useAuth();
  const themeMode = useTheme((state) => state.mode);

  useEffect(() => {
    applyTheme(themeMode);
    if (themeMode !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = (): void => {
      applyTheme("system");
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [themeMode]);

  const authenticated = auth.auth.authenticated;

  return (
    <div className="app">
      <Sidebar auth={auth.auth} />
      <main className="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/library" element={<Library authenticated={authenticated} />} />
          <Route path="/artists" element={<Artists />} />
          <Route path="/artists/:key" element={<ArtistDetail />} />
          <Route path="/groups" element={<Groups authenticated={authenticated} />} />
          <Route path="/groups/:id" element={<GroupDetail authenticated={authenticated} />} />
          <Route path="/search" element={<Search />} />
          <Route path="/admin" element={<Admin auth={auth} />} />
          <Route
            path="*"
            element={
              <Placeholder
                title="Halaman tidak ditemukan"
                phase="404"
                description="Alamat ini belum ada di Playfy."
                items={["Gunakan sidebar untuk kembali ke Home"]}
              />
            }
          />
        </Routes>
      </main>
      <Toaster />
      <PlayerHost />
      <NowPlayingBar />
    </div>
  );
}
