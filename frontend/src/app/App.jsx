import { useMemo, useState, useEffect, useRef } from 'react'
import PortalCliente from '../modulos/portal/PortalCliente'
import Sidebar       from './navegacion/Sidebar'
import TopBar        from './navegacion/TopBar'
import ParamsBar     from '../modulos/planificacion/ParamsBar'
import FleetTrial    from '../modulos/planificacion/FleetTrial'
import OrdersPanel   from '../modulos/planificacion/OrdersPanel'
import RouteMap      from '../modulos/rutas/RouteMap'
import ErrorBoundary  from '../compartido/ui/ErrorBoundary'
import TruckStats    from '../modulos/planificacion/TruckStats'
import Inicio        from '../modulos/inicio/Inicio'
import Rutas         from '../modulos/rutas/Rutas'
import ResultadosEntrega from '../modulos/rutas/ResultadosEntrega'
import Cobranzas     from '../modulos/cobranzas/Cobranzas'
import Configuracion from '../modulos/configuracion/Configuracion'
import Registros     from '../modulos/auditoria/Registros'
import Login         from '../modulos/autenticacion/Login'
import Modal         from '../compartido/ui/Modal'
import HelpDrawer    from '../compartido/ui/HelpDrawer'
import {fechaLima, useOperacion} from './context/OperacionContext'
import {apiFetch} from '../infraestructura/http/cliente'
import {planUI} from '../compartido/datos/adaptadores'
import Reparto from '../modulos/reparto/Reparto'
import { planificar, separarReprogramados, hhmm } from '../modulos/planificacion/planner'
import { useAuth } from './context/AuthContext'
import { useAudit } from './context/AuditContext'
import { useToast } from './context/ToastContext'

const TITULOS = {
  inicio:    ['Inicio',                   'Resumen de la operación del día.'],
  algoritmo: ['Planificación de rutas',  'Compara la flota disponible y revisa los pedidos antes de confirmar la jornada.'],
  rutas:     ['Gestión de rutas',         'Consulta las rutas por vehículo, ajusta el orden de visita y revisa las entregas.'],
  cobranzas: ['Cobranzas',               'Consulta cobros, revisa operaciones digitales y liquida el efectivo del reparto.'],
  config:    ['Configuración',            'Capacidad de vehículos, reglas por cliente y accesos.'],
  reparto: ['Reparto', 'Pedidos asignados a su vehículo y jornada.'],
  registros: ['Registros de Auditoría',  'Trazabilidad de cambios: reglas, rutas, aprobaciones y cobros · RF-13 · RNF-09'],
}

// ── Modal de aprobación de ruta accesible (RF-09 / WCAG) ───────
function ModalAprobacion({ plan, usuario, onConfirmar, onCancelar }) {
  const ahora = new Date()
  const fecha = ahora.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const hora  = ahora.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })
  const totalPedidos = plan.rutas.reduce((s, r) => s + r.pedidos.length, 0)
  const conflictos   = plan.conflictos?.length ?? 0

  return (
    <Modal
      isOpen={true}
      onClose={onCancelar}
      title="Confirmar aprobación de plan"
      subtitle="RF-09 · Esta acción queda registrada en el log de auditoría con firma de usuario"
      maxWidth={520}
    >
      {/* Resumen del plan */}
      <div className="modal-grid">
        <div><div className="modal-lbl">Vehículos</div><div className="modal-val">{plan.n}</div></div>
        <div><div className="modal-lbl">Pedidos asignados</div><div className="modal-val">{totalPedidos}</div></div>
        <div><div className="modal-lbl">Jornada máxima</div><div className="modal-val" style={{ fontSize: 16 }}>{hhmm(plan.jornadaMax)}</div></div>
        <div><div className="modal-lbl">Distancia total</div><div className="modal-val" style={{ fontSize: 16 }}>{plan.kmTotal.toFixed(1)} km</div></div>
      </div>

      {/* Quién aprueba + cuándo */}
      <div className="modal-sep" />
      <div className="modal-meta">
        <div>
          <div className="modal-lbl">Aprobado por</div>
          <div style={{ fontWeight: 700, fontSize: 13 }}>{usuario.nombre}</div>
          <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 2 }}>{usuario.titulo}</div>
        </div>
        <div>
          <div className="modal-lbl">Fecha y hora</div>
          <div style={{ fontWeight: 700, fontSize: 13 }}>{fecha}</div>
          <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 2 }}>{hora}</div>
        </div>
      </div>

      {/* Advertencias */}
      {conflictos > 0 && (
        <div className="warnbox">
          <span>⚑</span>
          <div><b>{conflictos} parada{conflictos > 1 ? 's' : ''} con ventana horaria en conflicto.</b> Verifica con el asistente antes de aprobar.</div>
        </div>
      )}
      {plan.sinAsignar.length > 0 && (
        <div className="warnbox">
          <span>⚑</span>
          <div><b>{plan.sinAsignar.length} pedido{plan.sinAsignar.length > 1 ? 's' : ''} sin asignar.</b> No entrarán en la ruta aprobada.</div>
        </div>
      )}
      <div style={{ fontSize: 11.5, color: '#64748b', background: '#f8fafc', borderRadius: 8, padding: '9px 12px' }}>
        Esta acción no puede revertirse desde esta pantalla. El plan aprobado se enviará a Rutas.
      </div>

      <div className="modal-ft" style={{ margin: '14px -22px -20px', padding: '14px 22px' }}>
        <button className="btn out" onClick={onCancelar}>Cancelar</button>
        <button className="btn green" onClick={() => onConfirmar(fecha, hora)}>✓ Confirmar aprobación</button>
      </div>
    </Modal>
  )
}

// ── Badge de plan aprobado (RF-09) ────────────────────────────
function AprobacionBadge({ datos }) {
  return (
    <div className="aprobacion-badge">
      <span style={{ fontSize: 24 }}>✅</span>
      <div>
        <div style={{ fontWeight: 700, color: '#15803d', fontSize: 13 }}>Plan aprobado · Enviado a Rutas</div>
        <div style={{ fontSize: 11, color: '#64748b', marginTop: 3 }}>
          Aprobado por <strong>{datos.usuario}</strong> ({datos.titulo}) · {datos.fecha} {datos.hora}
          {' '} · {datos.n} vehículos · {datos.pedidos} pedidos
        </div>
      </div>
    </div>
  )
}

// ── Placeholder de acceso denegado (RNF-02) ───────────────────
function AccesoDenegado() {
  return (
    <div className="card">
      <div className="acceso-denegado">
        <div style={{ fontSize: 40 }}>🔒</div>
        <b>Acceso no autorizado</b>
        Tu rol no tiene permiso para ver este módulo. Contacta al Jefe de Distribución o al área de TI.
      </div>
    </div>
  )
}

// ── App principal ─────────────────────────────────────────────
export default function App() {
  const { usuario, puede, puedeAprobar } = useAuth()
  const { log } = useAudit()
  const [hash, setHash] = useState(window.location.hash)
  useEffect(() => {
    const actualizar = () => setHash(window.location.hash)
    window.addEventListener('hashchange', actualizar)
    return () => window.removeEventListener('hashchange', actualizar)
  }, [])
  const enlace = new URLSearchParams(hash.slice(1)).get('pedido')
  if (enlace !== null) return <PortalCliente key={enlace} enlace={enlace} />

  // Si no hay sesión → pantalla de login
  if (!usuario) return <Login />

  return <AppInterna usuario={usuario} puede={puede} puedeAprobar={puedeAprobar} log={log} />
}

function AppInterna({ usuario, puede, puedeAprobar, log }) {
  const { toast } = useToast()

  // Módulo inicial según rol
  const operacion=useOperacion()
  const {fecha,setFecha,vehiculos,pedidos,refresh,setPlan}=operacion
  const hoy = fechaLima()
  const historica = fecha < hoy
  const puedeVerEntregas = puede('rutas') && ['asistente', 'jefe'].includes(usuario.rol)
  const moduloInicial = puede('reparto') ? 'reparto' : puede('inicio') ? 'inicio' : puede('cobranzas') ? 'cobranzas' : puede('config') ? 'config' : 'registros'

  const [modulo, setModulo]         = useState(moduloInicial)
  const [movil, setMovil] = useState(() => window.matchMedia('(max-width: 720px)').matches)
  const [menuMovil, setMenuMovil] = useState(false)
  const [menuEscritorio, setMenuEscritorio] = useState(() => {
    try { return localStorage.getItem('siprd_menu') !== 'oculto' } catch { return true }
  })
  const botonMenu = useRef(null)
  const botonCerrarMenu = useRef(null)
  const menuVisible = movil ? menuMovil : menuEscritorio
  const menuSuperpuesto = movil && menuMovil && !puede('reparto')
  const [alertaEntrega, setAlertaEntrega] = useState(null)
  const [seccionConfiguracion, setSeccionConfiguracion] = useState('vehiculos')
  const [criterio, setCriterio]     = useState('jornada')
  const [turno, setTurno]           = useState('dia')
  const [jornadaMax, setJornadaMax] = useState(8)
  const [seleccion, setSeleccion]   = useState(6)
  const [calculando, setCalculando] = useState(false)
  const [helpOpen, setHelpOpen]     = useState(false)
  // RF-09: aprobación
  const [modalAprob, setModalAprob] = useState(false)
  const [aprobacion, setAprobacion] = useState(null)

  useEffect(() => {
    const media = window.matchMedia('(max-width: 720px)')
    function ajustar({ matches }) {
      setMovil(matches)
      setMenuMovil(false)
    }
    media.addEventListener('change', ajustar)
    return () => media.removeEventListener('change', ajustar)
  }, [])

  function cambiarMenu(visible) {
    if (movil) setMenuMovil(visible)
    else {
      setMenuEscritorio(visible)
      try { localStorage.setItem('siprd_menu', visible ? 'visible' : 'oculto') } catch { /* Disponible durante esta sesión. */ }
    }
    if (!visible || movil) requestAnimationFrame(() => (visible ? botonCerrarMenu : botonMenu).current?.focus())
  }

  // Atajos de teclado globales (Heurística #7: Flexibilidad y eficiencia de uso)
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Ignorar si el foco está en un campo de texto
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault()
        setHelpOpen(prev => !prev)
        return
      }

      if (e.altKey) {
        const modulosMap = {
          '1': 'inicio',
          '2': 'algoritmo',
          '3': 'rutas',
          '4': 'cobranzas',
          '5': 'config',
          '6': 'registros',
        }
        const target = modulosMap[e.key]
        if (target && puede(target)) {
          e.preventDefault()
          setModulo(target)
          toast.info(`Navegaste a: ${TITULOS[target]?.[0] || target}`, { duration: 1800 })
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [puede, toast])

  const disponibles = useMemo(() => vehiculos.filter(v => v.activo && v.estado_operativo === 'DISPONIBLE'), [vehiculos])
  const [elegidos,setElegidos]=useState(null),[selector,setSelector]=useState(false)
  const propios = disponibles.filter(v => /^DEMO6-V[1-6]$/.test(v.codigo_externo)).sort((a, b) => a.placa.localeCompare(b.placa))
  const externos = disponibles.filter(v => v.codigo_externo?.startsWith('EXT-')).sort((a, b) => a.placa.localeCompare(b.placa))
  const seleccionadosExternos = externos.filter(v => elegidos?.includes(v.id))
  const flota = [...propios.filter(v => !elegidos || elegidos.includes(v.id)), ...seleccionadosExternos]
  const tieneExterno = seleccionadosExternos.length > 0
  const cambiarVehiculo = (id, incluir) => {
    setElegidos(incluir ? [...flota.map(v => v.id), id] : flota.filter(v => v.id !== id).map(v => v.id))
  }
  const planificables=pedidos.filter(p=>p.estado==='PENDIENTE')
  const reprogramados=[]
  const [escenarios,setEscenarios]=useState([])
  const [recomendado,setRecomendado]=useState(null)
  const [errorFlota,setErrorFlota]=useState('')
  const [planGuardado,setPlanGuardado]=useState(null)
  const vacio=planUI({rutas:[]},[],[],seleccion)
  const guardadoActual=planGuardado?.fecha===fecha ? planGuardado : null
  const plan=guardadoActual ? planUI(guardadoActual,vehiculos,pedidos,seleccion) : escenarios.find(e=>e.n===seleccion) || (operacion.plan?.fecha===fecha ? planUI(operacion.plan,vehiculos,pedidos) : vacio)
  const recalcTimerRef=useRef(0)
  const vehiculoIds=flota.map(v=>v.id)
  const replanificarId=operacion.plan?.estado==='CONFIRMADA'
    ? operacion.plan.id : operacion.plan?.id_planificacion_anterior ?? undefined
  const parametros={inicio_jornada:turno==='dia'?'07:30':'15:00',jornada_horas:jornadaMax,criterio}
  const llaveFlota=vehiculoIds.join(',')
  const llavePedidos=planificables.filter(p=>p.habilitado_despacho!==false).map(p=>p.id).join(',')
  const recalcular=async()=>{
    const peticion=++recalcTimerRef.current
    setEscenarios([]);setRecomendado(null);setErrorFlota('')
    setPlanGuardado(null);setAprobacion(null)
    if (historica || operacion.fechaCargada!==fecha || !vehiculoIds.length || (!llavePedidos && !replanificarId)) {
      setCalculando(false)
      return
    }
    setCalculando(true)
    try{
      const comparacion=await apiFetch('/planificaciones/comparar-flota',{
        method:'POST',body:JSON.stringify({fecha,vehiculo_ids:vehiculoIds,parametros,replanificar_id:replanificarId}),
      })
      if(peticion!==recalcTimerRef.current)return
      const resultados=comparacion.escenarios.map(sol=>planUI(sol,vehiculos,pedidos,sol.n))
      setEscenarios(resultados)
      setRecomendado(comparacion.recomendado)
      setSeleccion(comparacion.recomendado ?? resultados.at(-1).n)
    }catch(e){if(peticion===recalcTimerRef.current)setErrorFlota(e.message)}finally{if(peticion===recalcTimerRef.current)setCalculando(false)}
  }
  useEffect(()=>{
    if(modulo==='algoritmo' && !selector && guardadoActual?.estado!=='CONFIRMADA')recalcular()
    return ()=>{recalcTimerRef.current++}
  },[modulo,fecha,operacion.fechaCargada,llaveFlota,llavePedidos,replanificarId,criterio,turno,jornadaMax,selector])
  const guardarPropuesta=async()=>{
    if(planGuardado?.fecha===fecha)return planGuardado
    if(!escenarios.length && operacion.plan && operacion.plan.rutas.length===seleccion && (operacion.plan.parametros?.criterio || 'jornada')===criterio && (operacion.plan.parametros?.jornada_horas || 8)===jornadaMax && (operacion.plan.parametros?.inicio_jornada || '07:30').slice(0,5)===(turno==='dia'?'07:30':'15:00'))return operacion.plan
    if (operacion.fechaCargada!==fecha || calculando || !escenarios.some(e=>e.n===seleccion && e.rutas.length)) {
      throw new Error('Calcula y selecciona un escenario con rutas antes de guardar.')
    }
    const raw=await apiFetch('/planificaciones',{method:'POST',body:JSON.stringify({fecha,vehiculo_ids:vehiculoIds.slice(0,seleccion),parametros,replanificar_id:replanificarId})})
    setPlanGuardado(raw);setPlan(raw);return raw
  }

  const moverPedido = async (pedido,delta) => {
    setCalculando(true)
    try {
      const raw=await guardarPropuesta()
      const ruta=raw.rutas.find(r=>r.paradas.some(s=>String(s.pedido_id)===String(pedido.pedido_id)))
      if(!ruta)throw new Error('El pedido no pertenece a la propuesta guardada.')
      const i=ruta.paradas.findIndex(s=>String(s.pedido_id)===String(pedido.pedido_id)),j=i+delta
      if(j<0||j>=ruta.paradas.length)return
      const grupos=raw.rutas.map(r=>({id_ruta:r.id,parada_ids:r.paradas.map(s=>s.id)}))
      const ids=grupos.find(g=>g.id_ruta===ruta.id).parada_ids
      ;[ids[i],ids[j]]=[ids[j],ids[i]]
      const actualizado=await apiFetch(`/planificaciones/${raw.id}/distribucion`,{method:'PUT',body:JSON.stringify({rutas:grupos})})
      setPlanGuardado(actualizado);setPlan(actualizado);toast.success('Orden guardado; horarios y capacidades verificados.')
    }catch(e){toast.error(e.message)}finally{setCalculando(false)}
  }

  const descartarPlan = () => {
    setAprobacion(null)
    setPlanGuardado(null)
    setSeleccion(recomendado ?? escenarios.at(-1)?.n ?? 1)
    log(usuario, 'Algoritmo', 'Descartó plan de ruteo', 'Se restableció el escenario a la configuración estándar de 5 vehículos')
    toast.info('Plan descartado. Escenario restablecido a valores por defecto.')
  }

  const guardarBorrador = async () => {
    try{await guardarPropuesta();toast.success('Propuesta guardada en la base de datos.');await refresh()}catch(e){toast.error(e.message)}
  }

  // RF-09: confirmar aprobación y persistir en backend
  const confirmarAprobacion = async (fechaTexto, hora) => {
    setCalculando(true)
    try{
      const guardado=await guardarPropuesta()
      const confirmado=await apiFetch(`/planificaciones/${guardado.id}/confirmar`,{method:'POST'})
      setPlanGuardado(confirmado);setPlan(confirmado)
      setAprobacion({usuario:usuario.nombre,titulo:usuario.titulo,fecha:fechaTexto,hora,n:confirmado.rutas.length,pedidos:confirmado.rutas.reduce((s,r)=>s+r.paradas.length,0)})
      setModalAprob(false);await refresh();toast.success('Planificación confirmada y disponible para reparto.')
    }catch(e){toast.error(e.message)}finally{setCalculando(false)}
  }

  const [titulo, subtitulo] = TITULOS[modulo] ?? ['', '']

  return (
    <div className={`app${puede('reparto') ? ' app-reparto' : ''}${menuVisible ? '' : ' menu-oculto'}`}>
      {/* Centro de Ayuda y Heurísticas (Heurística #10) */}
      {selector && (
        <Modal isOpen title="Seleccionar vehículos" onClose={() => setSelector(false)}>
          {[['Flota propia', propios], ['Vehículos externos', externos]].map(([grupo, unidades]) => (
            <fieldset key={grupo} style={{ border: 0, marginBottom: 12 }}>
              <legend>{grupo}</legend>
              {!unidades.length && <p>No hay vehículos disponibles en este grupo.</p>}
              {unidades.map(v => (
                <label key={v.id} style={{ display: 'block', padding: 8 }}>
                  <input type="checkbox" checked={flota.some(x => x.id === v.id)}
                    onChange={e => cambiarVehiculo(v.id, e.target.checked)} />
                  {' '}{v.placa} · {v.modelo} · {v.capacidad_kg} kg · {v.capacidad_m3} m³
                </label>
              ))}
            </fieldset>
          ))}
          <button className="btn blue" onClick={() => setSelector(false)}>Aplicar y recalcular</button>
        </Modal>
      )}
      <HelpDrawer isOpen={helpOpen} onClose={() => setHelpOpen(false)} />

      {/* Modal de aprobación */}
      {modalAprob && (
        <ModalAprobacion
          plan={plan}
          usuario={usuario}
          onConfirmar={confirmarAprobacion}
          onCancelar={() => setModalAprob(false)}
        />
      )}

      {menuSuperpuesto && <div className="nav-fondo" onClick={() => cambiarMenu(false)} aria-hidden="true" />}
      <div className="nav-panel" aria-hidden={!menuVisible} inert={menuVisible ? undefined : ''}
        onKeyDown={e => { if (e.key === 'Escape' && menuVisible) cambiarMenu(false) }}>
        <Sidebar activo={modulo} onCambiar={destino => {
          setAlertaEntrega(null); setModulo(destino)
          if (movil) cambiarMenu(false)
        }} onOpenHelp={() => { if (movil) setMenuMovil(false); setHelpOpen(true) }}
          cerrarRef={botonCerrarMenu} onCerrar={() => cambiarMenu(false)} />
      </div>

      <main className="main" inert={menuSuperpuesto ? '' : undefined}>
        {operacion.error && <div className="warnbox">{operacion.error}</div>}
        <TopBar titulo={titulo} subtitulo={subtitulo} usuario={usuario} mostrarFecha={modulo !== 'algoritmo'} onOpenHelp={() => setHelpOpen(true)}
          menuVisible={menuVisible} menuRef={botonMenu} onCambiarMenu={() => cambiarMenu(!menuVisible)}
          onVerAlerta={puedeVerEntregas ? aviso => {
            setAlertaEntrega(aviso); setModulo('rutas')
          } : undefined} />

        {/* ── Inicio ─────────────────────── */}
        {modulo === 'inicio' && (puede('inicio') ? <Inicio /> : <AccesoDenegado />)}

        {/* ── Algoritmo ──────────────────── */}
        {modulo === 'algoritmo' && (puede('algoritmo') ? (
          <div className="operacion-flujo">
            <section className="operacion-etapa" aria-labelledby="plan-preparacion">
              <h2 id="plan-preparacion">Preparar la jornada</h2>
            <ParamsBar
              criterio={criterio} setCriterio={setCriterio}
              turno={turno} setTurno={setTurno}
              jornadaMax={jornadaMax} setJornadaMax={setJornadaMax}
              onEditarReglas={() => {
                setSeccionConfiguracion('reglas')
                setModulo('config')
              }}
            />

            <div className="btns" aria-label="Próximas jornadas">
              {[1, 2].map(dias => {
                const dia = new Date(`${hoy}T12:00:00Z`)
                dia.setUTCDate(dia.getUTCDate() + dias)
                const valor = dia.toISOString().slice(0, 10)
                return <button key={valor} className="btn out" aria-pressed={fecha === valor}
                  onClick={() => setFecha(valor)}>{dias === 1 ? 'Mañana' : 'Pasado mañana'} · {valor.slice(5).split('-').reverse().join('/')}</button>
              })}
            </div>

            {historica ? <div className="warnbox">
              <span>Las jornadas pasadas son de solo lectura.</span>
              {puede('rutas') && <button className="btn out" onClick={() => setModulo('rutas')}>Consultar rutas de esta jornada</button>}
            </div> : (
            <div className="btns">
            <button className="btn out" onClick={()=>setSelector(true)}>
              Seleccionar vehículos · {flota.length - seleccionadosExternos.length} propios + {seleccionadosExternos.length} externos
            </button>
            {escenarios.length > 0 && recomendado === null && externos.length > 0 && !tieneExterno &&
              <button className="btn out" onClick={() => setSelector(true)}>Probar con un vehículo externo</button>}
            </div>
            )}
            </section>
            {!historica && <>
            <FleetTrial
              escenarios={escenarios}
              seleccion={seleccion}
              onSeleccionar={n=>{setSeleccion(n);setPlanGuardado(null);setAprobacion(null)}}
              recomendado={recomendado}
              error={errorFlota || (operacion.fechaCargada===fecha && !calculando && !escenarios.length
                ? (!flota.length ? 'Selecciona al menos un vehículo disponible.'
                  : planificables.length && !llavePedidos ? 'Hay pedidos pendientes, pero ninguno está habilitado para despacho.'
                  : pedidos.length ? 'La jornada tiene pedidos, pero ninguno está pendiente de planificación.'
                  : 'No hay pedidos programados para esta jornada.') : '')}
              onRecalcular={recalcular}
              calculando={calculando}
              jornadaMax={jornadaMax}
            />

            <section className="operacion-etapa" aria-labelledby="plan-revision">
            <h2 id="plan-revision">Revisar pedidos y rutas</h2>
            <div className="split">
              <OrdersPanel onMover={moverPedido} ocupado={calculando} plan={plan} reprogramados={reprogramados} noPlanificables={plan.sinAsignar.filter(p=>p.codigo==='RESTRICCION_O_COORDENADAS')} />
              <ErrorBoundary>
                <RouteMap plan={plan} />
              </ErrorBoundary>
            </div>

            <details className="operacion-detalle">
              <summary>Ver carga y jornada por vehículo</summary>
              <TruckStats plan={plan} jornadaMax={jornadaMax} />
            </details>
            </section>

            {/* Zona de acciones + aprobación */}
            <section className="operacion-etapa" aria-labelledby="plan-guardar">
            <h2 id="plan-guardar">Guardar la planificación</h2>
            <div className="actions">
              <div>
                {/* Advertencias de conflicto RF-06 */}
                {(plan.conflictos?.length ?? 0) > 0 && (
                  <div className="warnbox" style={{ marginBottom: 8 }}>
                    <span>⚠️</span>
                    <div>
                      <b>{plan.conflictos.length} parada{plan.conflictos.length > 1 ? 's' : ''} llegarán fuera de su ventana horaria.</b>
                      {' '}Revisa la pestaña Pedidos (ícono ⚠️) o ajusta el número de vehículos.
                    </div>
                  </div>
                )}
                {reprogramados.length > 0 && (
                  <div className="warnbox">
                    <span>⚑</span>
                    <div>
                      <b>{reprogramados.length} pedidos se movieron a otro día.</b> Sus clientes no
                      atienden hoy. Revísalos en la pestaña Reprogramados.
                    </div>
                  </div>
                )}
                <div className="n">
                  Fecha operativa: {fecha} · Criterio:{' '}
                  {criterio === 'jornada' ? 'reducir duración de jornada' : 'menor distancia'} · Turno{' '}
                  {turno === 'dia' ? 'día' : 'noche'} · Motor: optimización por zonas · {plan.fuente || 'pendiente de cálculo'}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-end' }}>
                {/* RF-09: badge o botones de aprobación */}
                {aprobacion ? (
                  <AprobacionBadge datos={aprobacion} />
                ) : (
                  <div className="btns">
                    <button type="button" className="btn out" onClick={descartarPlan} title="Restablecer escenario por defecto">
                      Descartar plan
                    </button>
                    <button type="button" className="btn out" disabled={calculando || !plan.rutas.length} onClick={guardarBorrador} title="Guardar cambios temporalmente">
                      Guardar como borrador
                    </button>
                    {puedeAprobar() ? (
                      <button className="btn green" disabled={calculando || !plan.rutas.length} onClick={() => setModalAprob(true)}>
                        Confirmar y publicar rutas
                      </button>
                    ) : (
                      <button className="btn out" disabled title="Su rol no tiene permiso para confirmar rutas">
                        🔒 Confirmación restringida
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
            </section>
            </>}
          </div>
        ) : <AccesoDenegado />)}

        {/* ── Rutas ──────────────────────── */}
        {modulo === 'rutas' && (puede('rutas') ? (
          puedeVerEntregas && (historica || alertaEntrega?.fecha === fecha)
            ? <ResultadosEntrega key={alertaEntrega?.id ?? 'general'} alerta={alertaEntrega} onLimpiarAlerta={() => setAlertaEntrega(null)} />
            : <Rutas />
        ) : <AccesoDenegado />)}

        {/* ── Cobranzas ──────────────────── */}
        {modulo === 'cobranzas' && (puede('cobranzas') ? <Cobranzas /> : <AccesoDenegado />)}

        {/* ── Configuración ──────────────── */}
        {modulo === 'config' && (puede('config') ? <Configuracion seccionInicial={seccionConfiguracion} /> : <AccesoDenegado />)}

        {modulo === 'reparto' && (puede('reparto') ? <Reparto /> : <AccesoDenegado />)}

        {/* ── Registros de auditoría ─────── */}
        {modulo === 'registros' && (puede('registros') ? <Registros /> : <AccesoDenegado />)}
      </main>
    </div>
  )
}
