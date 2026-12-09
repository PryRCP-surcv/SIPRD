import { useEffect, useMemo, useState } from 'react'
import { useOperacion } from '../../app/context/OperacionContext'
import { apiFetch } from '../../infraestructura/http/cliente'
import { planUI } from '../../compartido/datos/adaptadores'
import ErrorBoundary from '../../compartido/ui/ErrorBoundary'
import Metricas from '../../compartido/ui/Metricas'
import { motivosEntrega } from '../reparto/motivosEntrega'
import RouteMap from './RouteMap'
import DetalleEntrega from './DetalleEntrega'

const resultados = {
  ENTREGADA: 'Exitosa', FALLIDA: 'Fallida', EN_CAMINO: 'En camino', SIN_RESULTADO: 'Sin resultado',
}
const hora = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', timeStyle: 'short' })
const kilometros = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 })
const sinFilas = []

function contarResultados(filas) {
  const conteo = { ENTREGADA: 0, FALLIDA: 0, EN_CAMINO: 0, SIN_RESULTADO: 0 }
  for (const fila of filas) conteo[fila.estado] += 1
  return conteo
}

function ResumenRutas({ grupos, total, procesados, onVerRuta, onVerPedidos }) {
  return <section className="card" aria-label="Resumen por vehículo">
    <div className="ch historial-resumen-cabecera">
      <div><h3>Resumen por vehículo</h3><p>{procesados} de {total} pedidos procesados · {total - procesados} pendientes</p></div>
      <button className="btn out" onClick={onVerPedidos}>Ver todos los pedidos</button>
    </div>
    <div className="tw" role="region" aria-label="Tabla de rutas históricas" tabIndex={0}>
      <table className="historial-tabla">
        <thead><tr>
          <th scope="col">Vehículo</th><th scope="col">Repartidor</th><th scope="col">Pedidos</th>
          <th scope="col">Resultados</th><th scope="col">Duración est.</th><th scope="col">Distancia est.</th>
          <th scope="col">Detalle</th>
        </tr></thead>
        <tbody>{grupos.map(grupo => {
          const cantidad = grupo.filas.length
          const { ENTREGADA: exitosas, FALLIDA: fallidas } = grupo.conteo
          const pendientes = cantidad - exitosas - fallidas
          return <tr key={grupo.id}>
            <th scope="row"><strong>{grupo.placa}</strong>{grupo.zona && <small>{grupo.zona}</small>}</th>
            <td>{grupo.repartidor || '—'}</td><td>{cantidad}</td>
            <td>
              <div className="historial-progreso" aria-hidden="true">
                <span className="estado-entregada" style={{ flexGrow: exitosas }} />
                <span className="estado-fallida" style={{ flexGrow: fallidas }} />
                <span style={{ flexGrow: pendientes }} />
              </div>
              <small>{exitosas} exitosas · {fallidas} fallidas · {pendientes} pendientes</small>
            </td>
            <td>{grupo.duracion_min == null ? '—' : `${grupo.duracion_min} min`}</td>
            <td>{grupo.distancia_km == null ? '—' : `${kilometros.format(grupo.distancia_km)} km`}</td>
            <td><button className="btn out" aria-label={`Ver ruta ${grupo.placa}`} onClick={() => onVerRuta(grupo.id)}>Ver ruta</button></td>
          </tr>
        })}</tbody>
      </table>
    </div>
  </section>
}

export default function ResultadosEntrega({ alerta, onLimpiarAlerta }) {
  const { fecha } = useOperacion()
  const [consulta, setConsulta] = useState(null)
  const [ruta, setRuta] = useState('')
  const [estado, setEstado] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [detalle, setDetalle] = useState(null)
  const [verPedidos, setVerPedidos] = useState(false)
  const aviso = alerta?.fecha === fecha ? alerta : null

  useEffect(() => {
    const controller = new AbortController()
    setRuta('')
    setEstado('')
    setBusqueda('')
    setDetalle(null)
    setVerPedidos(false)
    apiFetch(`/reparto/resultados?fecha=${fecha}`, { signal: controller.signal })
      .then(filas => { if (!controller.signal.aborted) setConsulta({ fecha, filas }) })
      .catch(error => { if (!controller.signal.aborted) setConsulta({ fecha, error: error.message }) })
    return () => controller.abort()
  }, [fecha])

  const actual = consulta?.fecha === fecha ? consulta : null
  const filas = actual?.filas ?? sinFilas
  const agrupadas = useMemo(() => {
    const grupos = new Map()
    for (const fila of filas) {
      const id = String(fila.ruta_id)
      if (!grupos.has(id)) grupos.set(id, { id, placa: fila.placa, zona: fila.zona,
        repartidor: fila.repartidor, plan_id: fila.plan_id, distancia_km: fila.km,
        duracion_min: fila.duracion_min, filas: [] })
      grupos.get(id).filas.push(fila)
    }
    return [...grupos.values()].map(grupo => ({ ...grupo, conteo: contarResultados(grupo.filas) }))
  }, [filas])
  const conteo = contarResultados(filas)
  const procesados = conteo.ENTREGADA + conteo.FALLIDA
  const mostrarPedidos = Boolean(aviso || ruta || verPedidos)
  const seleccionadas = ruta ? agrupadas.filter(grupo => grupo.id === ruta) : agrupadas
  const planMapa = useMemo(() => planUI({ rutas: agrupadas.filter(grupo => !ruta || grupo.id === ruta)
    .map(grupo => ({ ...grupo, vehiculo: { placa: grupo.placa }, paradas: grupo.filas })) }), [agrupadas, ruta])
  const termino = busqueda.trim().toLocaleLowerCase('es-PE')
  const visibles = seleccionadas.map(grupo => ({ ...grupo, filas: grupo.filas.filter(fila =>
    (!aviso || fila.pedido_id === aviso.pedido_id) && (!estado || fila.estado === estado)
      && `${fila.pedido} ${fila.cliente} ${fila.repartidor ?? ''}`.toLocaleLowerCase('es-PE').includes(termino)
  ) })).filter(grupo => grupo.filas.length)

  return <section className="operacion-flujo" aria-label="Resultados de entrega">
    {aviso && <section className="card ch">
      <div><strong>{aviso.pedido} · {motivosEntrega[aviso.motivo] || aviso.motivo}</strong><p>{aviso.observacion}</p></div>
      <button className="btn out" onClick={onLimpiarAlerta}>Volver a rutas</button>
    </section>}
    <section className="card">
      <div className="ch"><div><h3>Resultados de entrega</h3><p>Jornada de solo lectura{filas.length > 0 && filas.every(fila => fila.demostracion) ? ' · Datos de demostración' : ''}</p></div></div>
      {actual && !actual.error && <>
        <div className="historial-indicadores">
          <Metricas etiqueta="Totales de la jornada" items={[
            { nombre: 'Rutas', valor: agrupadas.length, tono: 'morado' },
            { nombre: 'Pedidos', valor: filas.length, tono: 'azul' },
            { nombre: 'Exitosas', valor: conteo.ENTREGADA, tono: 'verde' },
            { nombre: 'Fallidas', valor: conteo.FALLIDA, tono: 'rojo' },
            { nombre: 'En camino', valor: conteo.EN_CAMINO, tono: 'ambar' },
            { nombre: 'Sin resultado', valor: conteo.SIN_RESULTADO },
          ]} />
        </div>
        <nav className="historial-flota" aria-label="Rutas de la jornada">
          <button className="btn out" aria-pressed={!mostrarPedidos} onClick={() => { setRuta(''); setVerPedidos(false); if (aviso) onLimpiarAlerta() }}>Todas las rutas</button>
          {agrupadas.map(grupo => <button key={grupo.id} className="btn out" aria-pressed={ruta === grupo.id}
            onClick={() => { setRuta(grupo.id); if (aviso) onLimpiarAlerta() }}>
            {grupo.placa} · {grupo.conteo.ENTREGADA + grupo.conteo.FALLIDA}/{grupo.filas.length}
          </button>)}
        </nav>
      </>}
    </section>
    {!actual ? <p className="empty" role="status">Consultando resultados…</p>
      : actual.error ? <p className="empty" role="alert">{actual.error}</p>
      : filas.length === 0 ? <p className="empty">No hay rutas confirmadas para esta jornada.</p>
      : <div className="split historial-contenido">
        {!mostrarPedidos ? <ResumenRutas grupos={agrupadas} total={filas.length} procesados={procesados}
          onVerRuta={setRuta} onVerPedidos={() => setVerPedidos(true)} /> : <section className="card" aria-label="Pedidos de la jornada">
          <div className="ch historial-resumen-cabecera">
            <div><h3>{ruta ? `Pedidos de ${seleccionadas[0]?.placa ?? 'la ruta'}` : 'Pedidos de la jornada'}</h3></div>
            {!aviso && <button className="btn out" onClick={() => { setRuta(''); setVerPedidos(false) }}>Volver al resumen</button>}
          </div>
          <div className="ch historial-filtros">
            <label>Resultado <select aria-label="Resultado" value={estado} onChange={e => setEstado(e.target.value)}>
              <option value="">Todos</option>
              {Object.entries(resultados).map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
            </select></label>
            <input type="search" aria-label="Buscar pedido, cliente o repartidor" placeholder="Buscar pedido, cliente o repartidor"
              value={busqueda} onChange={e => setBusqueda(e.target.value)} />
          </div>
          {visibles.length === 0 && <p className="empty">Ninguna entrega coincide con los filtros.</p>}
          {visibles.map(grupo => <section key={grupo.id} className="historial-ruta">
            <div className="ch">
              <div><h3>{grupo.placa}{grupo.zona ? ` · ${grupo.zona}` : ''}</h3>
                <p>{grupo.repartidor || 'Repartidor sin identificar'} · {grupo.filas.length} pedidos visibles</p></div>
            </div>
            <ol className="historial-pedidos">
              {grupo.filas.map(fila => <li key={fila.pedido_id}>
                <button className="historial-pedido" onClick={() => setDetalle(fila)}
                  aria-label={`Ver detalle de ${fila.pedido}`}>
                  <span className="reparto-seq">{fila.secuencia}</span>
                  <span><strong>{fila.cliente}</strong><small>{fila.pedido} · {fila.direccion}</small>
                    {fila.motivo && <small>{motivosEntrega[fila.motivo] || fila.motivo}</small>}</span>
                  <span className={`historial-estado estado-${fila.estado.toLowerCase()}`}>{resultados[fila.estado]}
                    {fila.hora && <small>{hora.format(new Date(fila.hora))}</small>}</span>
                </button>
              </li>)}
            </ol>
          </section>)}
        </section>}
        <ErrorBoundary><RouteMap plan={planMapa} /></ErrorBoundary>
      </div>}
    {detalle && <DetalleEntrega fila={detalle} estado={resultados[detalle.estado]} onClose={() => setDetalle(null)} />}
  </section>
}
