import { useState, useRef, useEffect, useMemo } from 'react'
import {fechaLima, useOperacion} from '../../app/context/OperacionContext'
import {apiFetch} from '../../infraestructura/http/cliente'
import {planUI} from '../../compartido/datos/adaptadores'
import { useAuth } from '../../app/context/AuthContext'
import { useAudit } from '../../app/context/AuditContext'
import { useToast } from '../../app/context/ToastContext'
import RouteMap from './RouteMap'
import ErrorBoundary from '../../compartido/ui/ErrorBoundary'
import Modal from '../../compartido/ui/Modal'

/**
 * Módulo Rutas — gestión en vivo.
 *
 * Incluye soporte para Deshacer (Heurística #3), filtrado de paradas
 * y confirmación visual de sincronización en tiempo real (Heurística #1).
 */

const ESTADO_CHIP = {
  entregado: { label: 'Entregado',  clase: 'c-gn', icon: '✓' },
  ATENDIDA:  { label: 'Atendida',   clase: 'c-gn', icon: '✓' },
  en_camino: { label: 'En camino',  clase: 'c-md', icon: '🚚' },
  EN_CAMINO: { label: 'En camino',  clase: 'c-md', icon: '🚚' },
  pendiente: { label: 'Pendiente',  clase: 'c-lo', icon: '⏳' },
  PENDIENTE: { label: 'Pendiente',  clase: 'c-lo', icon: '⏳' },
  NO_ATENDIDA: { label: 'No atendida', clase: 'c-hi', icon: '✕' },
  CANCELADA: { label: 'Cancelada',  clase: 'c-hi', icon: '✕' },
  bloqueado: { label: 'Bloqueado',  clase: 'c-hi', icon: '🔒' },
}

const esEntregada = (p) => p && (p.estado === 'entregado' || p.estado === 'ATENDIDA')
const esEnCamino  = (p) => p && (p.estado === 'en_camino' || p.estado === 'EN_CAMINO')
const esPendiente = (p) => p && (p.estado === 'pendiente' || p.estado === 'PENDIENTE')

function chipEstado(estado, bloqueado) {
  const key = bloqueado ? 'bloqueado' : estado
  const { label, clase, icon } = ESTADO_CHIP[key] ?? { label: estado, clase: 'c-lo', icon: '▫️' }
  return (
    <span className={`chip ${clase}`}>
      <span aria-hidden="true">{icon}</span> {label}
    </span>
  )
}

export default function Rutas() {
  const { usuario, puedeAprobar } = useAuth()
  const operacion=useOperacion()
  const historica = operacion.fecha < fechaLima()
  const RUTAS_ACTIVAS = historica ? operacion.rutasResumen : operacion.rutas
  const [ocupado,setOcupado]=useState(false)
  const { log }     = useAudit()
  const { toast }   = useToast()

  const recalcTimerRef = useRef(null)

  useEffect(() => {
    return () => {
      if (recalcTimerRef.current) clearTimeout(recalcTimerRef.current)
    }
  }, [])

  const [rutas, setRutas] = useState(() =>
    RUTAS_ACTIVAS.map(r => ({ ...r, paradas: r.paradas.map(p => ({ ...p })) }))
  )
  const [rutaActiva, setRutaActiva] = useState(() => rutas[0]?.id ?? 'R1')
  const [guardado, setGuardado]     = useState(false)
  const [filtroEstado, setFiltroEstado] = useState('todos') // 'todos' | 'pendiente' | 'en_camino' | 'entregado'
  const [evidencias, setEvidencias] = useState(null)
  const [traslado, setTraslado] = useState(null)

  useEffect(()=>{setRutas(RUTAS_ACTIVAS);setRutaActiva(prev=>RUTAS_ACTIVAS.some(r=>r.id===prev)?prev:RUTAS_ACTIVAS[0]?.id)},[operacion.plan,operacion.pedidos,operacion.vehiculos])
  const ruta = rutas.find(r => r.id === rutaActiva) ?? rutas[0]
  const destinos = traslado ? rutas.filter(r =>
    r.id !== traslado.origen && r.zona === traslado.zona && r.estado !== 'CANCELADA') : []
  const destino = destinos.find(r => String(r.id) === traslado?.destino)

  async function reasignar(evento) {
    evento.preventDefault()
    if (ocupado || !destino || operacion.plan?.id !== traslado.plan) return
    setOcupado(true)
    try {
      const plan = await apiFetch(`/planificaciones/${traslado.plan}/paradas/${traslado.parada}/reasignacion`, {
        method: 'PUT',
        body: JSON.stringify({
          ruta_origen_id: traslado.origen,
          ruta_destino_id: destino.id,
          posicion: traslado.posicion,
        }),
      })
      if (plan.fecha === operacion.fecha) {
        operacion.setPlan(plan)
        setRutaActiva(destino.id)
      }
      setTraslado(null)
      toast.success('Pedido reasignado. Ambas rutas fueron recalculadas.')
    } catch (error) {
      toast.error(error.message)
    } finally {
      setOcupado(false)
    }
  }

  const persistir=async(nuevas)=>{
    if(ocupado)return
    setOcupado(true)
    try{
      const raw=await apiFetch(`/planificaciones/${operacion.plan.id}/distribucion`,{method:'PUT',body:JSON.stringify({rutas:nuevas.map(r=>({id_ruta:r.id,parada_ids:r.paradas.map(p=>p.id)}))})})
      operacion.setPlan(raw);setRutas(planUI(raw,operacion.vehiculos,operacion.pedidos).rutas);setGuardado(true)
      toast.success('Orden y horarios guardados en la base de datos.')
    }catch(e){toast.error(e.message)}finally{setOcupado(false)}
  }
  const mover=(id,delta)=>{
    if(ocupado)return
    const pos=ruta.paradas.findIndex(p=>p.id===id),dest=pos+delta
    if(dest<0||dest>=ruta.paradas.length)return
    const fijo=p=>p.bloqueado||['entregado','en_camino'].includes(p.estado)
    if(pos<0 || fijo(ruta.paradas[pos])||fijo(ruta.paradas[dest])){toast.warning('No se pueden mover paradas atendidas, en camino o bloqueadas.');return}
    const ps=[...ruta.paradas];[ps[pos],ps[dest]]=[ps[dest],ps[pos]]
    persistir(rutas.map(r=>r.id===ruta.id?{...r,paradas:ps.map((p,i)=>({...p,orden:i+1,secuencia:i+1}))}:r))
  }
  const subir=id=>mover(id,-1),bajar=id=>mover(id,1)
  const toggleBloqueo=async(id)=>{
    const p=ruta.paradas.find(x=>x.id===id)
    try{await apiFetch(`/planificaciones/${operacion.plan.id}/paradas/${id}/bloqueo`,{method:'PUT',body:JSON.stringify({bloqueada:!p.bloqueado})});await operacion.refresh();toast.success('Bloqueo guardado.')}catch(e){toast.error(e.message)}
  }
  const guardar=()=>persistir(rutas)
  const recalcularPendientes=async()=>{
    if(ocupado)return
    setOcupado(true)
    try{
      const propuesta=await apiFetch('/planificaciones',{method:'POST',body:JSON.stringify({fecha:operacion.fecha,replanificar_id:operacion.plan.id,vehiculo_ids:rutas.map(r=>r.vehiculo.id),parametros:operacion.plan.parametros})})
      operacion.setPlan(propuesta);setGuardado(false);toast.success('Nueva versión calculada. Revísela y confírmela antes de publicarla.')
    }catch(e){toast.error(e.message)}finally{setOcupado(false)}
  }
  const confirmar=async()=>{
    try{const raw=await apiFetch(`/planificaciones/${operacion.plan.id}/confirmar`,{method:'POST'});operacion.setPlan(raw);toast.success('Nueva versión confirmada.')}catch(e){toast.error(e.message)}
  }
  const abrirEvidencias=async(p)=>{
    try{
      const lista=await apiFetch(`/reparto/paradas/${p.id}/evidencias`)
      const archivos=await Promise.all(lista.map(async e=>{
        const respuesta=await apiFetch(`/reparto/evidencias/${e.id}/archivo`)
        return {...e, url:URL.createObjectURL(await respuesta.blob())}
      }))
      setEvidencias({parada:p,archivos})
    }catch(e){toast.error(e.message)}
  }
  const cerrarEvidencias=()=>{
    evidencias?.archivos.forEach(e=>URL.revokeObjectURL(e.url))
    setEvidencias(null)
  }
  if(!ruta)return <div className="card" style={{padding:20}}>No hay rutas guardadas para la fecha seleccionada.</div>

  // ── Métricas y filtrado (Soporte dual interfaz y esquema siprd) ──
  const ent = ruta.paradas.filter(esEntregada).length
  const enc = ruta.paradas.filter(esEnCamino).length
  const pen = ruta.paradas.filter(esPendiente).length
  const pct = ruta.paradas.length ? Math.round((ent / ruta.paradas.length) * 100) : 0

  const paradasVisibles = ruta.paradas.filter(p => {
    if (filtroEstado === 'todos') return true
    if (filtroEstado === 'entregado' || filtroEstado === 'ATENDIDA') return esEntregada(p)
    if (filtroEstado === 'en_camino' || filtroEstado === 'EN_CAMINO') return esEnCamino(p)
    if (filtroEstado === 'pendiente' || filtroEstado === 'PENDIENTE') return esPendiente(p)
    return p.estado === filtroEstado
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

      {traslado && operacion.plan?.id === traslado.plan &&
        <Modal isOpen title="Reasignar pedido" subtitle={traslado.cliente}
          onClose={() => !ocupado && setTraslado(null)}>
          <form onSubmit={reasignar} style={{ display: 'grid', gap: 12 }}>
            <label>Vehículo de destino{' '}
              <select required value={traslado.destino} disabled={ocupado} onChange={e => {
                const id = e.target.value
                const nuevo = destinos.find(r => String(r.id) === id)
                setTraslado({ ...traslado, destino: id, posicion: (nuevo?.paradas.length ?? 0) + 1 })
              }}>
                <option value="">Seleccionar vehículo de la misma zona</option>
                {destinos.map(r => <option key={r.id} value={r.id}>
                  {r.vehiculo.placa} · {r.paradas.length} paradas
                </option>)}
              </select>
            </label>
            {destino && <label>Posición en la ruta{' '}
              <select value={traslado.posicion} disabled={ocupado} onChange={e =>
                setTraslado({ ...traslado, posicion: Number(e.target.value) })}>
                {destino.paradas.map((p, i) => <option key={p.id} value={i + 1}>
                  {i + 1} · Antes de {p.cliente}
                </option>)}
                <option value={destino.paradas.length + 1}>Al final de la ruta</option>
              </select>
            </label>}
            <button className="btn blue" disabled={!destino || ocupado}>
              {ocupado ? 'Verificando rutas…' : 'Guardar reasignación'}
            </button>
          </form>
        </Modal>}

      {evidencias&&<Modal isOpen title="Evidencias de entrega" subtitle={`${evidencias.parada.cliente} · Parada ${evidencias.parada.orden}`} onClose={cerrarEvidencias} maxWidth={760}>
        {evidencias.archivos.length===0?<p>No hay fotografías registradas para esta entrega.</p>:<div className="evidencias-grid">{evidencias.archivos.map(e=><figure key={e.id} className="evidencia-item">{e.tipo?.startsWith('image/')?<img src={e.url} alt={`Evidencia de entrega: ${e.nombre}`}/>:<a href={e.url} target="_blank" rel="noreferrer">Abrir archivo adjunto</a>}<figcaption>{e.nombre}</figcaption></figure>)}</div>}
      </Modal>}

      {historica && <p className="warnbox">Jornada histórica · Solo lectura</p>}
      {operacion.plan && <p>
        Versión {operacion.plan.numero_version} · {operacion.plan.estado}
        {operacion.plan.responsable && ` · Responsable: ${operacion.plan.responsable}`}
        {` · Jornada: ${operacion.plan.fecha}`}
        {operacion.plan.fecha_confirmacion && ` · Confirmada: ${new Date(operacion.plan.fecha_confirmacion).toLocaleString('es-PE', {timeZone:'America/Lima'})}`}
      </p>}
      {!historica && operacion.plan?.estado !== 'CONFIRMADA' && puedeAprobar() && (
        <button className="btn green" onClick={confirmar} disabled={ocupado}>Confirmar planificación revisada</button>
      )}
      <h2 className="operacion-titulo">Rutas por vehículo</h2>
      {/* Selector de rutas con affordances visuales claros */}
      <div className="metricas-grid">
        {rutas.map(r => {
          const entR  = r.paradas.filter(esEntregada).length
          const totR  = r.paradas.length
          const pctR  = totR ? Math.round((entR / totR) * 100) : 0
          const activ = r.id === rutaActiva
          return (
            <button
              key={r.id}
              onClick={() => setRutaActiva(r.id)}
              className="card tarjeta-ruta"
              style={{ '--color-ruta': r.color }}
              aria-pressed={activ}
            >
              <strong>{r.vehiculo.placa}</strong>
              <span>{[r.zona, r.vehiculo.conductor].filter(Boolean).join(' · ')}</span>
              <span className="tarjeta-ruta-progreso" aria-hidden="true"><i style={{ width: `${pctR}%` }} /></span>
              <small>{entR}/{totR} entregas · {pctR}%</small>
            </button>
          )
        })}
      </div>

      {/* Panel principal de la ruta */}
      <div className="card">
        {/* Cabecera */}
        <div className="ch">
          <div>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="rt" style={{ background: ruta.color, fontSize: 12 }}>{ruta.id}</span>
              {ruta.vehiculo.conductor}
              <span style={{ fontWeight: 400, color: '#64748b', fontSize: 12 }}>— {ruta.vehiculo.placa} {ruta.vehiculo.marca}</span>
            </h3>
            <p>Salida: {ruta.horaInicio} · {ruta.paradas.length} paradas · Reordena o bloquea paradas; los cambios se sincronizan en vivo.</p>
          </div>
          <div className="btns">
            {!historica && <button
              type="button"
              className={`btn ${guardado ? 'btn-secondary' : 'btn-primary'}`}
              onClick={guardar}
            >
              {guardado ? '✓ Cambios Sincronizados' : '💾 Guardar y Sincronizar'}
            </button>}
          </div>
        </div>

        {/* KPIs de la ruta */}
        <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid #e6e9ef', flexWrap: 'wrap' }}>
          {[['Entregados', ent, '#16A34A'], ['En camino', enc, '#d97706'], ['Pendientes', pen, '#64748b']].map(([l, n, c]) => (
            <div key={l} style={{ flex: '1 1 120px', padding: '12px 18px', borderRight: '1px solid #f1f4f8' }}>
              <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700, letterSpacing: .5, marginBottom: 2 }}>{l.toUpperCase()}</div>
              <div style={{ fontSize: 24, fontWeight: 800, color: c }}>{n}</div>
            </div>
          ))}
          <div style={{ flex: '1 1 140px', padding: '12px 18px' }}>
            <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700, letterSpacing: .5, marginBottom: 2 }}>PROGRESO</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <div style={{ flex: 1, height: 7, borderRadius: 4, background: '#e2e8f0', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${pct}%`, background: 'linear-gradient(90deg,#2563EB,#16A34A)', borderRadius: 4 }} />
              </div>
              <strong style={{ fontSize: 14, color: '#2563EB' }}>{pct}%</strong>
            </div>
          </div>
        </div>

        {/* Filtros de paradas (Heurística #6) */}
        <div style={{ padding: '8px 16px', display: 'flex', flexWrap: 'wrap', gap: 8, borderBottom: '1px solid #e2e8f0', background: '#fafbfc' }}>
          {[
            ['todos', 'Todas las paradas'],
            ['pendiente', 'Pendientes'],
            ['en_camino', 'En camino'],
            ['entregado', 'Entregadas'],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={filtroEstado === k}
              onClick={() => setFiltroEstado(k)}
              style={{
                background: filtroEstado === k ? '#ffffff' : 'transparent',
                border: filtroEstado === k ? '1px solid #cbd5e1' : '1px solid transparent',
                borderRadius: 6,
                padding: '4px 10px',
                fontSize: 11.5,
                fontWeight: filtroEstado === k ? 700 : 500,
                color: filtroEstado === k ? '#0f172a' : '#64748b',
                cursor: 'pointer'
              }}
            >
              {label} ({k === 'todos' ? ruta.paradas.length : ruta.paradas.filter(p => p.estado === k).length})
            </button>
          ))}
        </div>

        {/* Tabla de paradas */}
        <div className="tw">
          <table>
            <thead>
              <tr>
                <th style={{ width: 36, textAlign: 'center' }}>#</th>
                <th>CLIENTE</th>
                <th>DIRECCIÓN</th>
                <th>VENTANA</th>
                <th className="num">BULTOS</th>
                <th>ESTADO</th>
                <th style={{ width: 140, textAlign: 'center' }}>ACCIONES</th>
              </tr>
            </thead>
            <tbody>
              {paradasVisibles.map((p) => {
                const bloq = p.bloqueado
                const inmutable = historica || ocupado || ['entregado','en_camino','cancelada'].includes(p.estado)
                const tieneDestino = rutas.some(r =>
                  r.id !== ruta.id && r.zona === ruta.zona && r.estado !== 'CANCELADA')
                const realIdx = ruta.paradas.findIndex(item => item.id === p.id)
                const canSubir = realIdx > 0 && ruta.paradas[realIdx - 1]?.estado !== 'entregado'
                const canBajar = realIdx >= 0 && realIdx < ruta.paradas.length - 1 && ruta.paradas[realIdx + 1]?.estado !== 'entregado'

                return (
                  <tr key={p.id} style={{ opacity: inmutable ? .65 : 1, background: bloq ? '#fff7f7' : undefined }}>
                    <td style={{ fontWeight: 800, color: ruta.color, textAlign: 'center', fontSize: 13 }}>{p.orden}</td>
                    <td className="cli">
                      <b>{p.cliente}</b>
                      <i style={{ color: p.prioridad === 'Alta' ? '#b91c1c' : undefined }}>
                        {p.prioridad === 'Alta' ? '🔥 Alta prioridad' : p.prioridad}
                      </i>
                    </td>
                    <td className="adr">{p.dir}</td>
                    <td className="win">{p.ventana}</td>
                    <td className="num">{p.bultos}</td>
                    <td>
                      {chipEstado(p.estado, bloq)}
                      {p.horaReal && <span style={{ display: 'block', fontSize: 10, color: '#64748b', marginTop: 2 }}>{p.horaReal}</span>}
                    </td>
                    <td>
                      {!inmutable && (
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}>
                          <button
                            type="button"
                            title={canSubir ? `Mover parada de ${p.cliente} hacia arriba` : 'No se puede subir más'}
                            aria-label={`Subir parada de ${p.cliente}`}
                            disabled={!canSubir || bloq}
                            onClick={() => subir(p.id)}
                            style={{
                              width: 28, height: 28, borderRadius: 6,
                              border: '1px solid #cbd5e1', background: '#fff',
                              fontSize: 13, cursor: canSubir ? 'pointer' : 'not-allowed', display: 'grid', placeItems: 'center'
                            }}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            title={canBajar ? `Mover parada de ${p.cliente} hacia abajo` : 'No se puede bajar más'}
                            aria-label={`Bajar parada de ${p.cliente}`}
                            disabled={!canBajar || bloq}
                            onClick={() => bajar(p.id)}
                            style={{
                              width: 28, height: 28, borderRadius: 6,
                              border: '1px solid #cbd5e1', background: '#fff',
                              fontSize: 13, cursor: canBajar ? 'pointer' : 'not-allowed', display: 'grid', placeItems: 'center'
                            }}
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            title={bloq ? `Desbloquear entrega de ${p.cliente}` : `Bloquear entrega de ${p.cliente}`}
                            aria-label={bloq ? 'Desbloquear parada' : 'Bloquear parada'}
                            onClick={() => toggleBloqueo(p.id)}
                            style={{
                              width: 28, height: 28, borderRadius: 6,
                              border: `1px solid ${bloq ? '#fca5a5' : '#cbd5e1'}`,
                              background: bloq ? '#fee2e2' : '#fff',
                              fontSize: 12, cursor: 'pointer', display: 'grid', placeItems: 'center'
                            }}
                          >
                            {bloq ? '🔓' : '🔒'}
                          </button>
                        </div>
                      )}
                      {!inmutable && !bloq && tieneDestino && <button type="button"
                        className="btn out" style={{fontSize:11, marginTop:6}}
                        onClick={() => setTraslado({
                          plan: operacion.plan.id, parada: p.id, cliente: p.cliente,
                          origen: ruta.id, zona: ruta.zona, destino: '', posicion: 1,
                        })}>Cambiar vehículo</button>}
                      {inmutable && (
                        <button className="btn out" style={{fontSize:11,padding:'5px 8px'}} onClick={()=>abrirEvidencias(p)}>📷 Evidencias</button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* Nota de recálculo */}
        <div className="foot">
          <span>El recálculo respeta las paradas ya entregadas · Motor heurístico CVRPTW</span>
          {!historica && <button
            type="button"
            className="btn btn-primary"
            style={{ fontSize: 12, padding: '6px 14px' }}
            onClick={recalcularPendientes}
          >
            ↻ Recalcular pendientes
          </button>}
        </div>
      </div>

      {/* Monitoreo en Mapa Real Leaflet / OpenStreetMap */}
      <div style={{ marginTop: 18 }}>
        <div style={{ marginBottom: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>Monitoreo Satelital y Vial de Flota</h3>
            <p style={{ margin: '3px 0 0', fontSize: 12, color: '#64748b' }}>Posicionamiento georreferenciado real en Lima Metropolitana con OpenStreetMap y capas de satélite</p>
          </div>
        </div>
        <ErrorBoundary>
          <RouteMap plan={{ id: operacion.plan?.id, rutas: rutas.map(r => ({ ...r, pedidos: r.paradas })) }} />
        </ErrorBoundary>
      </div>

    </div>
  )
}
