export default function Metricas({ etiqueta, items }) {
  return <dl className="metricas-grid" aria-label={etiqueta}>
    {items.map(({ nombre, valor, tono = '', icono }) => (
      <div key={nombre} className={`card metrica ${tono}${icono ? ' con-icono' : ''}`}>
        <dt>{nombre}{icono && <span className="metrica-icono" aria-hidden="true">{icono}</span>}</dt>
        <dd>{valor}</dd>
      </div>
    ))}
  </dl>
}
