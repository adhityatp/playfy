interface CaptchaFieldProps {
  svg: string | null;
  loading: boolean;
  error: string | null;
  value: string;
  onChange: (value: string) => void;
  onRefresh: () => void;
}

export function CaptchaField({
  svg,
  loading,
  error,
  value,
  onChange,
  onRefresh,
}: CaptchaFieldProps): React.ReactElement {
  return (
    <div className="captcha">
      <div className="captcha-row">
        <div className="captcha-box" aria-hidden={!svg}>
          {svg ? (
            <div dangerouslySetInnerHTML={{ __html: svg }} />
          ) : (
            <span className="muted small">{loading ? "memuat…" : "captcha gagal dimuat"}</span>
          )}
        </div>
        <button type="button" className="btn btn-ghost" onClick={onRefresh} disabled={loading}>
          Muat ulang
        </button>
      </div>

      <label className="field">
        <span>Kode captcha (5 huruf)</span>
        <input
          className="input"
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={5}
          value={value}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
          placeholder="ABCDE"
        />
      </label>
      {error ? <div className="form-error">{error}</div> : null}
    </div>
  );
}
