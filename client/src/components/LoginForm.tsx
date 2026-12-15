import { useState } from "react";
import { CaptchaField } from "./CaptchaField";
import { useCaptcha, type UseAuth } from "../hooks/useAuth";
import { ApiClientError } from "../lib/api";
import { useToasts } from "../store/toast";

export function LoginForm({ auth }: { auth: UseAuth }): React.ReactElement {
  const { captcha, loading, error: captchaError, reload } = useCaptcha();
  const pushToast = useToasts((state) => state.push);

  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [answer, setAnswer] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (!captcha) {
      setSubmitError("Captcha belum siap.");
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    setCooldown(null);
    try {
      await auth.login({
        username,
        password,
        captchaId: captcha.captchaId,
        captchaAnswer: answer,
      });
      setPassword("");
      setAnswer("");
      pushToast("Login berhasil.", "success");
    } catch (error) {
      const message = error instanceof ApiClientError ? error.message : "Login gagal.";
      setSubmitError(message);
      setAnswer("");
      await reload();
      if (error instanceof ApiClientError && error.status === 429) {
        setCooldown("Tunggu 15 menit sebelum mencoba lagi.");
      }
      pushToast(message, "error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="card login" onSubmit={onSubmit}>
      <header className="card-head">
        <h2>Login admin</h2>
        <p className="muted">
          Ingest, edit, dan hapus lagu butuh sesi admin. Mendengarkan tetap terbuka di LAN.
        </p>
      </header>

      <label className="field">
        <span>Username</span>
        <input
          className="input"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          autoComplete="username"
          required
        />
      </label>

      <label className="field">
        <span>Password</span>
        <input
          className="input"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password"
          required
        />
      </label>

      <CaptchaField
        svg={captcha?.svg ?? null}
        loading={loading}
        error={captchaError}
        value={answer}
        onChange={setAnswer}
        onRefresh={() => {
          setAnswer("");
          void reload();
        }}
      />

      {submitError ? <div className="form-error">{submitError}</div> : null}
      {cooldown ? <div className="form-hint">{cooldown}</div> : null}

      <button className="btn btn-primary" type="submit" disabled={submitting || loading}>
        {submitting ? "Memproses…" : "Masuk"}
      </button>

      <p className="muted small">
        Kredensial awal ada di <code>/root/playfy/.env</code> (AUTH_USER / AUTH_PASSWORD).
      </p>
    </form>
  );
}
