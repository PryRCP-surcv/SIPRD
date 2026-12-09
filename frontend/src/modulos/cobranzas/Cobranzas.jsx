import { useState, useMemo, useEffect } from 'react'
import {useOperacion} from '../../app/context/OperacionContext'
import {apiFetch} from '../../infraestructura/http/cliente'
import { useAuth } from '../../app/context/AuthContext'
import { useAudit } from '../../app/context/AuditContext'
import { useToast } from '../../app/context/ToastContext'
import Modal from '../../compartido/ui/Modal'
import Metricas from '../../compartido/ui/Metricas'
import LiquidacionEfectivo from './LiquidacionEfectivo'
import PagosDigitales from './PagosDigitales'

/**
 * Módulo Cobranzas — Validación de pagos.
 *
 * Incluye prevención de errores destructivos (modal obligatorio para motivo de rechazo),
 * soporte de Deshacer en validaciones (Heurística #3), y exportación a CSV (Heurística #7).
 */

const TIPO_ICON = { efectivo: '💵', transferencia: '📱', cheque: '🏦' }
const TIPO_COLOR = { efectivo: '#16A34A', transferencia: '#2563EB', cheque: '#7C3AED' }

function chipTipo(tipo) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: TIPO_COLOR[tipo] + '15', color: TIPO_COLOR[tipo], borderRadius: 5, padding: '2px 8px', fontSize: 11, fontWeight: 600 }}>
      <span aria-hidden="true">{TIPO_ICON[tipo]}</span> {tipo.charAt(0).toUpperCase() + tipo.slice(1)}
    </span>
  )
}

function chipEstado(estado) {
  const map = {
    validado: ['c-gn', '✓ Validado'],
    rechazado: ['c-hi', 'Observado'],
    pendiente: ['c-md', '⏳ Pend. validación'],
  }
  const [cls, label] = map[estado] ?? ['c-lo', estado]
  return <span className={`chip ${cls}`}>{label}</span>
}

export default function Cobranzas() {
  const { usuario,puede } = useAuth()
  const operacion=useOperacion()
  const { log }     = useAudit()
  const { toast }   = useToast()

  const [cobros, setCobros]         = useState([])
  const [seccion, setSeccion]       = useState('pedidos')
  const [cuentas, setCuentas]       = useState({ fecha: null, filas: [] })
  const [errorCuentas, setErrorCuentas] = useState('')
  useEffect(() => {
    if (seccion !== 'pedidos') return
    let vigente = true
    let ocupado = false
    const consultar = async () => {
      if (ocupado) return
      ocupado = true
      try {
        const filas = await apiFetch(`/cobros/por-pedido?fecha=${operacion.fecha}`)
        if (vigente) {
          setCuentas({ fecha: operacion.fecha, filas })
          setErrorCuentas('')
        }
      } catch (error) {
        if (vigente) setErrorCuentas(error.message)
      } finally {
        ocupado = false
      }
    }
    setErrorCuentas('')
    consultar()
    const timer = setInterval(consultar, 5000)
    return () => { vigente = false; clearInterval(timer) }
  }, [seccion, operacion.fecha])
  const [filtro, setFiltro]         = useState('todos')
  const [medio, setMedio] = useState('')
  const [modalDetalle, setModalDetalle] = useState(null)
  const [modalRechazo, setModalRechazo] = useState(null) // id del cobro a rechazar
  const [motivoRechazo, setMotivoRechazo] = useState('')
  const [busca, setBusca]           = useState('')
  const [ultimaJornada, setUltimaJornada] = useState(null)
  useEffect(() => {
    setFiltro('todos')
    setMedio('')
    setBusca('')
  }, [operacion.fecha])
  useEffect(() => {
    if (operacion.cargando || operacion.error || cobros.length) return
    let vigente = true
    apiFetch('/cobros/ultima-jornada').then(({ fecha }) => {
      if (vigente) setUltimaJornada(fecha)
    }).catch(() => {})
    return () => { vigente = false }
  }, [operacion.cargando, operacion.error, operacion.fecha, cobros.length])
  const [foto,setFoto]=useState(null)
  useEffect(()=>{setCobros(operacion.cobros)},[operacion.cobros])
  useEffect(()=>{let url;const cargar=async()=>{setFoto(null);if(!modalDetalle)return;try{const res=await apiFetch(`/cobros/${modalDetalle}/comprobante/archivo`);url=URL.createObjectURL(await res.blob());setFoto(url)}catch{}};cargar();return()=>{if(url)URL.revokeObjectURL(url)}},[modalDetalle])

  // Métricas calculadas
  const { pendientes, validados, rechazados, montoVal, montoPend } = useMemo(() => {
    let p = 0, v = 0, r = 0, mV = 0, mP = 0
    for (const c of cobros) {
      if (c.estado === 'pendiente') { p++; mP += c.monto }
      else if (c.estado === 'validado') { v++; mV += c.monto }
      else if (c.estado === 'rechazado') { r++ }
    }
    return { pendientes: p, validados: v, rechazados: r, montoVal: mV, montoPend: mP }
  }, [cobros])

  const filtrados = useMemo(() => {
    return cobros.filter(c => {
      if (filtro !== 'todos' && c.estado !== filtro) return false
      if (medio && c.medio_pago !== medio) return false
      if (busca) {
        const q = busca.toLowerCase().trim()
        const matchCli = (c.cliente ?? '').toLowerCase().includes(q)
        const matchCon = (c.conductor ?? '').toLowerCase().includes(q)
        const matchPed = String(c.pedido ?? '').toLowerCase().includes(q) || String(c.pedido_id ?? '').includes(q)
        return matchCli || matchCon || matchPed || String(c.ruta ?? '').toLowerCase().includes(q)
      }
      return true
    })
  }, [cobros, filtro, busca, medio])

  // ── Validación con soporte de Deshacer (Heurística #3) ─────────
  const validar = async (id) => {
    try{await apiFetch(`/cobros/${id}/contraste`,{method:'POST',body:JSON.stringify({resultado:'CONFORME'})});await operacion.refresh();setModalDetalle(null);toast.success('Pago confirmado por Tesorería.')}catch(e){toast.error(e.message)}
  }

  const iniciarRechazo = (id) => {
    setModalRechazo(id)
    setMotivoRechazo('')
    setModalDetalle(null)
  }

  const confirmarRechazo = async () => {
    if(!motivoRechazo.trim()){toast.warning('Indique la observación del pago.');return}
    try{await apiFetch(`/cobros/${modalRechazo}/contraste`,{method:'POST',body:JSON.stringify({resultado:'OBSERVADO',observacion:motivoRechazo.trim()})});await operacion.refresh();setModalRechazo(null);setMotivoRechazo('');toast.success('Observación guardada y disponible para el repartidor.')}catch(e){toast.error(e.message)}
  }
  const exportarExcel=async()=>{
    const filtros = new URLSearchParams({ fecha: operacion.fecha })
    const estado = { pendiente: 'PENDIENTE', validado: 'CONFORME', rechazado: 'OBSERVADO' }[filtro]
    if (estado) filtros.set('estado', estado)
    if (medio) filtros.set('medio', medio)
    if (busca.trim()) filtros.set('busca', busca.trim())
    try{const res=await apiFetch(`/cobros/exportacion.xlsx?${filtros}`);const url=URL.createObjectURL(await res.blob());const a=document.createElement('a');a.href=url;a.download=`arqueo_${operacion.fecha}.xlsx`;a.click();URL.revokeObjectURL(url)}catch(e){toast.error(e.message)}
  }

  const exportarCobrosCSV = () => {
    try {
      const headers = ['Pedido', 'Ruta', 'Repartidor', 'Cliente', 'Monto_PEN', 'Tipo', 'Hora_Reporte', 'Estado', 'Nota']
      const rows = filtrados.map(c => [
        `"#${c.pedido}"`,
        `"${c.ruta}"`,
        `"${String(c.conductor ?? '').replace(/"/g, '""')}"`,
        `"${String(c.cliente ?? '').replace(/"/g, '""')}"`,
        c.monto,
        c.tipo,
        `"${c.hora ?? ''}"`,
        c.estado,
        `"${String(c.nota || '').replace(/"/g, '""')}"`
      ])

      const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n')
      const encodedUri = encodeURI(csvContent)
      const link = document.createElement('a')
      link.setAttribute('href', encodedUri)
      link.setAttribute('download', `conciliacion_cobranzas_${new Date().toISOString().slice(0, 10)}.csv`)
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)

      toast.success(`Conciliación exportada con éxito (${filtrados.length} registros).`)
    } catch {
      toast.error('No se pudo exportar la tabla de cobranzas.')
    }
  }

  const cobroSeleccionado = modalDetalle ? cobros.find(c => c.id === modalDetalle) : null
  const cobroARechazar = modalRechazo ? cobros.find(c => c.id === modalRechazo) : null

  return (
    <>
      {/* Modal de Detalle de Cobro */}
      {cobroSeleccionado && (
        <Modal
          isOpen={true}
          onClose={() => setModalDetalle(null)}
          title={`Detalle de Cobro · Pedido #${cobroSeleccionado.pedido}`}
          subtitle="Verificación de pago para habilitar continuación de ruta"
          maxWidth={500}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div style={{ background: '#f8fafc', borderRadius: 8, padding: '10px 14px', border: '1px solid #f1f4f8' }}>
              <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 700, marginBottom: 3 }}>CLIENTE</div>
              <div style={{ fontWeight: 700, fontSize: 13, color: '#0f172a' }}>{cobroSeleccionado.cliente}</div>
            </div>
            <div style={{ background: '#f8fafc', borderRadius: 8, padding: '10px 14px', border: '1px solid #f1f4f8' }}>
              <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 700, marginBottom: 3 }}>REPARTIDOR</div>
              <div style={{ fontWeight: 600, fontSize: 12 }}>{cobroSeleccionado.conductor}</div>
              <span className="rt" style={{ background: cobroSeleccionado.color, marginTop: 4 }}>{cobroSeleccionado.ruta}</span>
            </div>
            <div style={{ background: '#f8fafc', borderRadius: 8, padding: '10px 14px', border: '1px solid #f1f4f8' }}>
              <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 700, marginBottom: 3 }}>MONTO</div>
              <div style={{ fontWeight: 800, fontSize: 20, color: '#0f172a' }}>S/ {cobroSeleccionado.monto.toLocaleString('es-PE')}</div>
            </div>
            <div style={{ background: '#f8fafc', borderRadius: 8, padding: '10px 14px', border: '1px solid #f1f4f8' }}>
              <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 700, marginBottom: 3 }}>TIPO Y HORA</div>
              <div>{chipTipo(cobroSeleccionado.tipo)}</div>
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>{cobroSeleccionado.hora}</div>
            </div>
          </div>

          {/* Comprobante */}
          {cobroSeleccionado.tipo !== 'efectivo' && !cobroSeleccionado.simulado && !cobroSeleccionado.integrado && (
            <div style={{ borderRadius: 8, border: '1px dashed #cbd5e1', padding: '16px', textAlign: 'center', background: '#fbfcfd' }}>
              {cobroSeleccionado.comprobante ? (
                <div>
                  <div style={{ fontSize: 32, marginBottom: 6 }}>🧾</div>
                  <div style={{ fontWeight: 700, fontSize: 13, color: '#0f172a' }}>Comprobante digital adjuntado</div>
                  {foto && <img src={foto} alt="Comprobante de pago" style={{maxWidth:'100%',maxHeight:320,objectFit:'contain'}}/>}
                  <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 3 }}>{cobroSeleccionado.nota || 'Comprobante adjunto para contraste por Tesorería'}</div>
                </div>
              ) : (
                <div>
                  <div style={{ fontSize: 32, marginBottom: 6 }}>⏳</div>
                  <div style={{ fontWeight: 700, fontSize: 13, color: '#b45309' }}>Comprobante pendiente de carga</div>
                  <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 3 }}>El repartidor aún no ha transmitido la captura</div>
                </div>
              )}
            </div>
          )}

          {cobroSeleccionado.simulado && <p>Pago simulado · {cobroSeleccionado.numero_operacion}</p>}
          {cobroSeleccionado.integrado && <p>Operación integrada · {cobroSeleccionado.numero_operacion}</p>}
          {cobroSeleccionado.tipo === 'efectivo' && (
            <div style={{ background: '#f0fdf4', borderRadius: 8, padding: '12px 14px', fontSize: 12, color: '#15803d', border: '1px solid #bbf7d0' }}>
              💵 <strong>Pago en efectivo recibido por el repartidor.</strong> No requiere comprobante bancario. Se concilia contra caja al retorno del vehículo.
            </div>
          )}

          {/* Acciones */}
          <div className="modal-ft" style={{ margin: '14px -22px -20px', padding: '14px 22px' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setModalDetalle(null)}>
              Cerrar
            </button>
            {puede('validar_cobros') && cobroSeleccionado.estado === 'pendiente' && (
              <>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={!puede('validar_cobros')} onClick={() => iniciarRechazo(cobroSeleccionado.id)}
                >
                  ✕ Rechazar
                </button>
                <button
                  type="button"
                  className="btn btn-success"
                  disabled={!puede('validar_cobros')} onClick={() => validar(cobroSeleccionado.id)}
                >
                  ✓ Validar Pago
                </button>
              </>
            )}
          </div>
        </Modal>
      )}

      {/* Modal Obligatorio de Motivo de Rechazo (Heurística #5 y #9) */}
      {cobroARechazar && (
        <Modal
          isOpen={true}
          onClose={() => setModalRechazo(null)}
          title="Rechazar Comprobante de Pago"
          subtitle={`Pedido #${cobroARechazar.pedido} · ${cobroARechazar.cliente}`}
          maxWidth={460}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ background: '#fee2e2', border: '1px solid #fca5a5', borderRadius: 8, padding: '10px 14px', fontSize: 12, color: '#991b1b' }}>
              ⚠️ <strong>El pago quedará observado</strong> hasta que el repartidor corrija el monto o comprobante y Tesorería lo confirme.
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#0f172a', display: 'block', marginBottom: 6 }}>
                Motivo del rechazo (obligatorio para el transportista):
              </label>
              <textarea
                rows={3}
                value={motivoRechazo}
                onChange={e => setMotivoRechazo(e.target.value)}
                placeholder="Ej. Imagen borrosa, monto no coincide con la factura o cuenta bancaria incorrecta..."
                style={{
                  width: '100%', border: '1px solid #cbd5e1', borderRadius: 8,
                  padding: '8px 12px', fontSize: 12, fontFamily: 'inherit', resize: 'vertical'
                }}
                autoFocus
              />
            </div>
          </div>

          <div className="modal-ft" style={{ margin: '16px -22px -20px', padding: '14px 22px' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setModalRechazo(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={confirmarRechazo}
              disabled={!motivoRechazo.trim()}
            >
              Confirmar Rechazo
            </button>
          </div>
        </Modal>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

        <Metricas etiqueta="Indicadores de cobranzas" items={[
          { nombre: 'Pend. validación', valor: pendientes, tono: 'ambar', icono: '⏳' },
          { nombre: 'Validados', valor: validados, tono: 'verde', icono: '✓' },
          { nombre: 'Observados', valor: rechazados, tono: 'rojo', icono: '✕' },
          { nombre: 'Monto validado', valor: `S/ ${montoVal.toLocaleString('es-PE')}`, tono: 'azul', icono: 'S/' },
          { nombre: 'Monto pendiente', valor: `S/ ${montoPend.toLocaleString('es-PE')}`, tono: 'ambar', icono: 'S/' },
        ]} />

        <nav className="tabs card secciones-operacion" aria-label="Secciones de Cobranzas">
          {[
            ['pedidos', 'Pedidos por cobrar'],
            ['cobros', 'Movimientos de cobro'],
            ['efectivo', 'Liquidación de efectivo'],
            ['digitales', 'Operaciones digitales'],
          ].map(([id, nombre]) => (
            <button key={id} type="button" className={seccion === id ? 'on' : ''}
              aria-pressed={seccion === id} onClick={() => setSeccion(id)}>{nombre}</button>
          ))}
        </nav>
        {seccion === 'pedidos' && <section className="card">
          <div className="ch">
            <div>
              <h3>Seguimiento de cobro por pedido</h3>
              <p>{cuentas.fecha === operacion.fecha ? `${cuentas.filas.length} pedidos de la jornada` : 'Consultando jornada…'}</p>
            </div>
          </div>
          {errorCuentas && <p role="alert" className="warnbox">{errorCuentas}</p>}
          <div className="tw">
            <table>
              <thead><tr><th>Pedido</th><th>Cliente</th><th>Importe</th><th>Validado</th><th>Por validar</th><th>Por cobrar</th><th>Estado</th><th>Detalle</th></tr></thead>
              <tbody>
                {cuentas.fecha === operacion.fecha && cuentas.filas.map(fila => {
                  const importe = Number(fila.importe)
                  const validado = Number(fila.validado)
                  const pendiente = Number(fila.pendiente)
                  const cancelado = ['CANCELADO', 'ANULADO'].includes(fila.estado_pedido)
                  const estado = cancelado ? 'Cancelado' : validado >= importe ? 'Pagado'
                    : Number(fila.efectivo) > 0 ? 'Efectivo por liquidar'
                    : pendiente > 0 ? 'Pendiente de validación'
                    : fila.observados > 0 ? 'Pago observado'
                    : validado > 0 ? 'Pago parcial' : 'Por cobrar'
                  const soles = monto => 'S/ ' + monto.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                  return <tr key={fila.id}>
                    <td>{fila.pedido}</td><td>{fila.cliente}</td><td>{soles(importe)}</td>
                    <td>{soles(validado)}</td><td>{soles(pendiente)}</td>
                    <td>{soles(cancelado ? 0 : Math.max(0, importe - validado - pendiente))}</td><td>{estado}</td>
                    <td>{(validado > 0 || pendiente > 0 || fila.observados > 0) && <button className="btn out" type="button" onClick={() => {
                      setFiltro('todos')
                      setMedio('')
                      setBusca(fila.pedido)
                      setSeccion('cobros')
                    }}>Ver movimientos</button>}</td>
                  </tr>
                })}
                {cuentas.fecha === operacion.fecha && !cuentas.filas.length && <tr><td colSpan={8} className="empty">No hay pedidos programados para esta jornada.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>}
        {seccion === 'efectivo' && <LiquidacionEfectivo key={operacion.fecha} fecha={operacion.fecha} cobros={cobros}
          onGuardar={operacion.refresh} puedeGuardar={puede('validar_cobros')} />}
        {seccion === 'digitales' && <PagosDigitales key={operacion.fecha} fecha={operacion.fecha}
          onCambio={operacion.refresh} puedeValidar={puede('validar_cobros')} />}
        {seccion === 'cobros' && <div className="card">
          <div className="ch">
            <div>
              <h3>Cobros de la jornada</h3>
              <p>Filtra por estado, medio de pago o pedido. Abre un cobro para ver su comprobante.</p>
            </div>
            <div className="btns">
              {pendientes > 0 && (
                <div style={{ background: '#fef3c7', border: '1px solid #fde68a', borderRadius: 8, padding: '6px 12px', fontSize: 11.5, color: '#92400e', fontWeight: 600 }}>
                  ⚑ {pendientes} pago{pendientes > 1 ? 's' : ''} reteniendo salida
                </div>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={exportarCobrosCSV}
                title="Descargar reporte de cobros en formato CSV"
              >
                <span>📥</span>
                <span>Exportar CSV</span>
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  exportarExcel()
                }}
                title="Descargar libro Excel oficial para arqueo de caja (openpyxl)"
              >
                <span>📊</span>
                <span>Exportar Excel (Arqueo)</span>
              </button>
            </div>
          </div>

          {/* Filtros + búsqueda accesible */}
          <div style={{ padding: '10px 16px', display: 'flex', gap: 10, borderBottom: '1px solid #e6e9ef', flexWrap: 'wrap', alignItems: 'center' }}>
            <select aria-label="Medio de pago" value={medio} onChange={e => setMedio(e.target.value)}>
              <option value="">Todos los medios</option>
              {[...new Set(cobros.map(c => c.medio_pago))].sort().map(m => <option key={m}>{m}</option>)}
            </select>
            <div className="tabs" style={{ padding: 0, border: 0, marginRight: 4 }}>
              {[['todos', 'Todos'], ['pendiente', 'Pendientes'], ['validado', 'Validados'], ['rechazado', 'Observados']].map(([k, l]) => (
                <button
                  key={k}
                  className={filtro === k ? 'on' : ''}
                  onClick={() => setFiltro(k)}
                  style={{
                    border: 0,
                    borderBottom: `2px solid ${filtro === k ? 'var(--blue)' : 'transparent'}`,
                    background: 'none',
                    padding: '7px 12px',
                    fontFamily: 'inherit',
                    fontSize: 12.5,
                    color: filtro === k ? 'var(--blue)' : '#64748b',
                    fontWeight: filtro === k ? 700 : 500,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {l}
                  <span className={`cnt${k === 'pendiente' ? ' warn' : k === 'rechazado' ? ' dang' : ''}`} style={{ marginLeft: 6 }}>
                    {cobros.filter(c => k === 'todos' ? true : c.estado === k).length}
                  </span>
                </button>
              ))}
            </div>

            <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
              <input
                value={busca}
                onChange={e => setBusca(e.target.value)}
                placeholder="Buscar por cliente, repartidor o pedido…"
                style={{ width: '100%', border: '1px solid #cbd5e1', borderRadius: 8, padding: '7px 32px 7px 12px', fontSize: 12, fontFamily: 'inherit' }}
                aria-label="Buscar cobros"
              />
              {busca && (
                <button
                  type="button"
                  onClick={() => setBusca('')}
                  style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 0, cursor: 'pointer', color: '#64748b', fontSize: 13 }}
                  aria-label="Limpiar búsqueda"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Tabla de Cobros */}
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th>RUTA</th>
                  <th>REPARTIDOR</th>
                  <th>CLIENTE</th>
                  <th className="num">MONTO</th>
                  <th>TIPO</th>
                  <th>HORA</th>
                  <th>COMP.</th>
                  <th>ESTADO</th>
                  <th style={{ width: 140, textAlign: 'center' }}>ACCIONES</th>
                </tr>
              </thead>
              <tbody>
                {filtrados.map(c => (
                  <tr key={c.id} style={{ background: c.estado === 'pendiente' ? '#fffef5' : undefined }}>
                    <td><span className="rt" style={{ background: c.color }}>{c.ruta}</span></td>
                    <td style={{ fontWeight: 600, fontSize: 12 }}>{c.conductor}</td>
                    <td className="cli"><b>{c.cliente}</b><i>#{c.pedido}</i></td>
                    <td className="num" style={{ fontWeight: 800, fontSize: 13.5 }}>S/ {c.monto.toLocaleString('es-PE')}</td>
                    <td>{chipTipo(c.tipo)}</td>
                    <td style={{ color: '#64748b', fontSize: 11.5 }}>{c.hora}</td>
                    <td style={{ textAlign: 'center' }}>
                      {c.tipo !== 'efectivo' ? (
                        c.comprobante ? <span title="Comprobante adjuntado" style={{ fontSize: 16 }}>🧾</span> : <span title="Sin imagen" style={{ fontSize: 16, opacity: 0.35 }}>🧾</span>
                      ) : (
                        <span style={{ color: '#94a3b8', fontSize: 11 }}>N/A</span>
                      )}
                    </td>
                    <td>{chipEstado(c.estado)}{c.simulado && <div><span className="chip c-lo">Pago simulado</span></div>}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}>
                        <button
                          type="button"
                          onClick={() => setModalDetalle(c.id)}
                          className="btn btn-secondary"
                          style={{ padding: '4px 10px', fontSize: 11 }}
                          title="Ver detalle de cobro"
                          aria-label={`Ver detalle de cobro de ${c.cliente}`}
                        >
                          Ver
                        </button>
                        {c.estado === 'pendiente' && (
                          <>
                            <button
                              type="button"
                              disabled={!puede('validar_cobros')} onClick={() => validar(c.id, '')}
                              className="btn btn-success"
                              style={{ padding: '4px 10px', fontSize: 11 }}
                              title="Aprobar pago"
                              aria-label={`Aprobar pago de S/ ${c.monto.toLocaleString('es-PE')} de ${c.cliente}`}
                            >
                              ✓
                            </button>
                            <button
                              type="button"
                              disabled={!puede('validar_cobros')} onClick={() => iniciarRechazo(c.id)}
                              className="btn btn-danger"
                              style={{ padding: '4px 8px', fontSize: 11 }}
                              title="Rechazar pago con motivo"
                              aria-label={`Rechazar pago de S/ ${c.monto.toLocaleString('es-PE')} de ${c.cliente}`}
                            >
                              ✕
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filtrados.length === 0 && (
                  <tr>
                    <td colSpan={9} className="empty">
                      <b>{operacion.error ? 'No se pudieron consultar los cobros' : operacion.cargando ? 'Cargando cobros…' : cobros.length ? 'Sin cobros en este filtro' : 'Sin cobros registrados para esta jornada'}</b>
                      {!operacion.error && !operacion.cargando && (cobros.length ? (
                        <p style={{ marginTop: 4, color: '#64748b' }}>Cambia el estado, el medio o el texto de búsqueda para ver otros resultados.</p>
                      ) : ultimaJornada && ultimaJornada !== operacion.fecha && (
                        <button type="button" className="btn out" style={{ margin: '10px auto 0' }} onClick={() => operacion.setFecha(ultimaJornada)}>
                          Ver última jornada con cobros ({ultimaJornada.split('-').reverse().join('/')})
                        </button>
                      ))}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="foot">
            <span>{filtrados.length} registros encontrados · Total mostrado: S/ {filtrados.reduce((s, c) => s + c.monto, 0).toLocaleString('es-PE')}</span>
          </div>
        </div>}

      </div>
    </>
  )
}
