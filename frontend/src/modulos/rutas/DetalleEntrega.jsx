import { useEffect, useState } from 'react'
import Modal from '../../compartido/ui/Modal'
import { apiFetch } from '../../infraestructura/http/cliente'
import { motivosEntrega } from '../reparto/motivosEntrega'

const fechaHora = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' })
const mostrarFecha = valor => valor ? fechaHora.format(new Date(valor)) : '—'
const soles = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' })

function Evidencias({ parada }) {
  const [respuesta, setRespuesta] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    const urls = []
    async function cargar() {
      try {
        const archivos = await apiFetch(`/reparto/paradas/${parada}/evidencias`, { signal: controller.signal })
        const fotos = await Promise.allSettled(archivos.map(async evidencia => {
          const archivo = await apiFetch(`/reparto/evidencias/${evidencia.id}/archivo`, { signal: controller.signal })
          const blob = await archivo.blob()
          if (controller.signal.aborted) return null
          const url = URL.createObjectURL(blob)
          urls.push(url)
          return { ...evidencia, url }
        }))
        if (!controller.signal.aborted) setRespuesta({ fotos, disponibles: fotos.flatMap(foto =>
          foto.status === 'fulfilled' && foto.value ? [foto.value] : []) })
      } catch (error) {
        if (!controller.signal.aborted) setRespuesta({ error: error.message })
      }
    }
    cargar()
    return () => { controller.abort(); urls.forEach(url => URL.revokeObjectURL(url)) }
  }, [parada])
  if (!respuesta) return <p role="status">Cargando evidencias…</p>
  if (respuesta.error) return <p role="alert">{respuesta.error}</p>
  if (!respuesta.fotos.length) return <p>No hay evidencias registradas en esta parada.</p>
  return <>
    {respuesta.disponibles.length !== respuesta.fotos.length && <p role="status">Algunos archivos ya no están disponibles.</p>}
    <div className="evidencias-grid">{respuesta.disponibles.map(foto => <figure key={foto.id} className="evidencia-item">
      {foto.tipo?.startsWith('image/') ? <img src={foto.url} alt={foto.descripcion || 'Evidencia de entrega'} />
        : <a href={foto.url} target="_blank" rel="noreferrer">Abrir evidencia</a>}
      <figcaption>{foto.descripcion || foto.nombre}</figcaption>
    </figure>)}</div>
  </>
}

export default function DetalleEntrega({ fila, estado, onClose }) {
  const [vista, setVista] = useState('detalles')
  return <Modal isOpen title="Detalle de la entrega" subtitle={`${fila.pedido} · ${fila.cliente}`} onClose={onClose} maxWidth={720}>
    {fila.demostracion && <p className="warnbox">Pedido de demostración</p>}
    <nav className="tabs" aria-label="Vistas del pedido">
      {[['detalles', 'Detalles'], ['incidencias', `Incidencias (${fila.incidencias.length})`], ['evidencias', 'Evidencias']].map(([id, texto]) =>
        <button key={id} className={id === vista ? 'on' : ''} aria-pressed={id === vista} onClick={() => setVista(id)}>{texto}</button>)}
    </nav>
    <div className="historial-detalle">
      {vista === 'detalles' && <dl className="modal-grid">
        {[['Resultado', estado], ['Ruta', fila.placa], ['Repartidor', fila.repartidor], ['Parada', fila.secuencia],
          ['Dirección', fila.direccion], ['Importe del pedido', soles.format(fila.importe)], ['Hora estimada', mostrarFecha(fila.eta)],
          ['Hora registrada', mostrarFecha(fila.hora)]].map(([etiqueta, valor]) =>
          <div key={etiqueta}><dt className="modal-lbl">{etiqueta}</dt><dd className="modal-val">{valor ?? '—'}</dd></div>)}
      </dl>}
      {vista === 'incidencias' && (fila.incidencias.length ? fila.incidencias.map(reporte =>
        <article key={reporte.id} className="historial-incidencia">
          <strong>{motivosEntrega[reporte.motivo] || reporte.motivo}</strong>
          <p>{reporte.observacion}</p>
          <small>{mostrarFecha(reporte.hora)}{reporte.registrado_por && ` · ${reporte.registrado_por}`}</small>
        </article>) : <p>No hay incidencias registradas para este pedido.</p>)}
      {vista === 'evidencias' && <Evidencias parada={fila.parada_id} />}
    </div>
  </Modal>
}
