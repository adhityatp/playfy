interface PlaceholderProps {
  title: string;
  phase: string;
  description: string;
  items: string[];
}

export function Placeholder({ title, phase, description, items }: PlaceholderProps): React.ReactElement {
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">{phase}</p>
          <h1>{title}</h1>
          <p className="muted">{description}</p>
        </div>
        <span className="badge">{phase} belum aktif</span>
      </header>

      <section className="card">
        <h2>Yang akan ada di sini</h2>
        <ul className="checklist">
          {items.map((item) => (
            <li key={item} className="pending">
              {item}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
