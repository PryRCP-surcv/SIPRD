import { useState, useEffect } from 'react'
import { DIAS_SEMANA } from '../../compartido/datos/demo/mockRutas'
import {useOperacion} from '../../app/context/OperacionContext'
import {apiFetch} from '../../infraestructura/http/cliente'
import {vehiculoUI} from '../../compartido/datos/adaptadores'
import Administracion from '../administracion/Administracion'
import Modal from '../../compartido/ui/Modal'
import { useAuth } from '../../app/context/AuthContext'
import { useAudit } from '../../app/context/AuditContext'
import { useToast } from '../../app/context/ToastContext'
import ConfirmDialog from '../../compartido/ui/ConfirmDialog'

/**
 * Módulo Configuración.
 *
 * Administra el maestro de vehículos y las reglas de atención por cliente.
 * Incluye diálogo de confirmación para acciones destructivas (Heurística #5)
 * y reversión de eliminación de reglas mediante Deshacer (Heurística #3).
 */

const DIAS_CORTOS = DIAS_SEMANA
const TODOS_DIAS  = [1, 2, 3, 4, 5, 6, 0]
const normalizarNombre = texto => texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()


const inputStyle = {
  border: '1px solid #cbd5e1',
  borderRadius: 6,
  padding: '6px 10px',
  fontSize: 12,
  fontFamily: 'inherit',
  color: '#0f172a',
  width: '100%',
  outline: 'none',
}

// ── Sub-formulario Vehículo (Alineado con siprd.vehiculos) ──────
function VehiculoRow({ v, onSave, onDelete }) {
  const [edit, setEdit] = useState(false)
  const [form, setForm] = useState({
    ...v,
    estado: v.estado || (v.activo ? 'DISPONIBLE' : 'INACTIVO'),
  })

  const f = (k) => (e) => {
    let val = e.target.value
    if (k === 'activo') val = e.target.checked
    else if (k === 'pesoMax' || k === 'volMax' || k === 'año') val = Number(val) || 0
    setForm(p => ({ ...p, [k]: val }))
  }

  const guardar = () => {
    const pMax = Number(form.pesoMax) || 1
    const vMax = Number(form.volMax) || 1
    const st = form.estado || (form.activo ? 'DISPONIBLE' : 'INACTIVO')
    const act = st !== 'INACTIVO'

    onSave({
      ...form,
      capacidad_kg: pMax * 1000,
      capacidad_m3: vMax,
      pesoMax: pMax,
      volMax: vMax,
      estado: st,
      activo: act,
      conductor: String(form.conductor || '').trim() || 'Sin conductor asignado',
    })
    setEdit(false)
  }

  const estadoBadge = (st) => {
    const map = {
      DISPONIBLE: ['c-gn', '✓ DISPONIBLE'],
      ASIGNADO: ['c-md', '🚚 ASIGNADO'],
      MANTENIMIENTO: ['c-hi', '🔧 MANTENIMIENTO'],
      INACTIVO: ['c-lo', '✕ INACTIVO'],
    }
    const [cls, label] = map[st] ?? ['c-lo', st]
    return <span className={`chip ${cls}`}>{label}</span>
  }

  return (
    <tr style={{ background: !v.activo ? '#fafafa' : undefined }}>
      <td>
        <span style={{ fontWeight: 700, fontSize: 12.5, color: 'var(--ink)' }}>{v.placa}</span>
        <span style={{ display: 'block', color: '#64748b', fontSize: 10.5 }}>
          {v.codigo_externo ? `${v.codigo_externo} · ` : ''}{v.marca} {v.modelo} · {v.año || 2022}
        </span>
      </td>
      <td>
        {edit ? (
          <input
            value={form.conductor}
            readOnly title="El acceso de reparto está asociado a la placa del vehículo"
            style={inputStyle}
            placeholder="Nombre del chofer"
            aria-label="Conductor"
          />
        ) : (
          <span style={{ fontWeight: 500 }}>{v.conductor}</span>
        )}
      </td>
      <td className="num">
        {edit ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
            <input
              type="number"
              value={form.pesoMax}
              onChange={f('pesoMax')}
              style={{ ...inputStyle, width: 68, textAlign: 'right' }}
              min={0.5}
              max={30}
              step={0.5}
              aria-label="Peso máximo en toneladas"
            />
            <span style={{ fontSize: 9.5, color: '#64748b' }}>{(Number(form.pesoMax) || 0) * 1000} kg</span>
          </div>
        ) : (
          <>
            <strong>{v.pesoMax}</strong> t
            <span style={{ display: 'block', fontSize: 10, color: '#64748b' }}>
              {(v.capacidad_kg ?? (v.pesoMax * 1000)).toLocaleString('es-PE')} kg
            </span>
          </>
        )}
      </td>
      <td className="num">
        {edit ? (
          <input
            type="number"
            value={form.volMax}
            onChange={f('volMax')}
            style={{ ...inputStyle, width: 64, textAlign: 'right' }}
            min={1}
            max={100}
            step={1}
            aria-label="Volumen máximo en m3"
          />
        ) : (
          <><strong>{v.volMax}</strong> m³</>
        )}
      </td>
      <td>
        {edit ? (
          <select
            value={form.estado || (form.activo ? 'DISPONIBLE' : 'INACTIVO')}
            onChange={(e) => {
              const nuevoEstado = e.target.value
              setForm(p => ({
                ...p,
                estado: nuevoEstado,
                activo: nuevoEstado !== 'MANTENIMIENTO' && nuevoEstado !== 'INACTIVO',
              }))
            }}
            style={{ ...inputStyle, fontSize: 11, padding: '4px 6px' }}
            aria-label="Estado operativo del vehículo en base de datos"
          >
            <option value="DISPONIBLE">DISPONIBLE</option>

            <option value="MANTENIMIENTO">MANTENIMIENTO</option>
            <option value="INACTIVO">INACTIVO</option>
          </select>
        ) : (
          estadoBadge(v.estado || (v.activo ? 'DISPONIBLE' : 'INACTIVO'))
        )}
      </td>
      <td style={{ textAlign: 'center' }}>
        {edit ? (
          <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}>
            <button type="button" className="btn btn-success" style={{ padding: '4px 10px', fontSize: 11 }} disabled={guardando} onClick={guardar}>Guardar</button>
            <button type="button" className="btn btn-secondary" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => setEdit(false)}>Cancelar</button>
          </div>
        ) : (
          <><button type="button" className="btn btn-secondary" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => setEdit(true)}>Editar</button>
          {onDelete && <button className="btn out" onClick={onDelete} disabled={!v.activo}>Desactivar</button>}</>
        )}
      </td>
    </tr>
  )
}

// ── Sub-formulario Regla (Alineado con siprd.reglas_cliente) ───
function ReglaRow({ r, onSave, onDelete, onCancelarNueva, clientes, soloConsulta = false }) {
  const [edit, setEdit]         = useState(!r.cliente_id)
  const [form, setForm]         = useState({ ...r, dias: r.dias ? [...r.dias] : null })
  const [sinRestr, setSinRestr] = useState(!r.dias)
  const [busqueda, setBusqueda] = useState('')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [desde, setDesde] = useState(r.ventana.split('–')[0] === r.ventana ? '' : r.ventana.split('–')[0])
  const [hasta, setHasta] = useState(r.ventana.split('–')[1] || '')
  const opciones = clientes.filter(c => c.id === form.cliente_id || normalizarNombre(c.nombre).includes(normalizarNombre(busqueda)))

  const toggleDia = (d) => setForm(p => {
    const dias = p.dias ? [...p.dias] : []
    return { ...p, dias: dias.includes(d) ? dias.filter(x => x !== d) : [...dias, d].sort() }
  })

  const guardar = async () => {
    if (!form.cliente_id) return setError('Selecciona un cliente.')
    if (!sinRestr && !form.dias?.length) return setError('Selecciona al menos un día.')
    if (Boolean(desde) !== Boolean(hasta) || (desde && desde >= hasta)) {
      return setError('Indica una hora de inicio y una hora de fin posterior.')
    }
    setError('')
    setGuardando(true)
    try {
      if (await onSave({ ...form, dias: sinRestr ? null : form.dias, hora_inicio: desde || null, hora_fin: hasta || null, tipo_restriccion: form.tipo_restriccion === 'VENTANA_HORARIA' && !desde ? 'RECIBE' : form.tipo_restriccion })) {
        setEdit(false)
      }
    } finally {
      setGuardando(false)
    }
  }

  return (
    <tr>
      <td className="cli" style={{ maxWidth: 220 }}>
        {edit ? (
          <div>
            {!r.cliente_id && <input type="search" aria-label="Buscar cliente para la regla" placeholder="Escribe el nombre"
              value={busqueda} onChange={e => setBusqueda(e.target.value)} style={inputStyle} />}
            <select value={form.cliente_id || ''} disabled={!!r.cliente_id}
              onChange={e => {
                const cliente = opciones.find(c => String(c.id) === e.target.value)
                setForm(p => ({ ...p, cliente_id: cliente?.id ?? null, cliente: cliente?.nombre }))
              }} style={inputStyle} aria-label="Cliente">
              <option value="">{opciones.length ? 'Seleccione cliente' : 'Sin coincidencias'}</option>
              {opciones.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </div>
        ) : (
          <><b>{r.cliente}</b><i>#{r.pedidoRef}</i></>
        )}
      </td>
      <td>
        {edit ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <label>Desde<input type="time" value={desde} onChange={e => setDesde(e.target.value)} style={inputStyle} /></label>
            <label>Hasta<input type="time" value={hasta} onChange={e => setHasta(e.target.value)} style={inputStyle} /></label>
            <small>Ambas horas vacías indican todo el día.</small>
          </div>
        ) : (
          <span className="win">{r.ventana}</span>
        )}
      </td>
      <td>
        {edit ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, cursor: 'pointer', fontWeight: 600 }}>
              <input type="checkbox" checked={sinRestr} onChange={e => setSinRestr(e.target.checked)} />
              {form.tipo_restriccion === 'NO_RECIBE' ? 'Todos los días' : 'Atiende todos los días'}
            </label>
            <label>
              <input type="checkbox" checked={form.tipo_restriccion === 'NO_RECIBE'}
                onChange={e => setForm(p => ({
                  ...p, tipo_restriccion: e.target.checked ? 'NO_RECIBE' : 'RECIBE',
                }))} /> Sin recepción
            </label>
            {!sinRestr && (
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {TODOS_DIAS.map(d => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleDia(d)}
                    style={{
                      width: 32, height: 26, borderRadius: 4,
                      border: `1px solid ${form.dias?.includes(d) ? 'var(--blue)' : '#cbd5e1'}`,
                      background: form.dias?.includes(d) ? 'var(--blue)' : '#fff',
                      color: form.dias?.includes(d) ? '#fff' : '#475569',
                      fontSize: 10.5, fontWeight: 700, cursor: 'pointer'
                    }}
                  >
                    {DIAS_CORTOS[d]}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            {r.tipo_restriccion === 'NO_RECIBE' && <small style={{ display: 'block' }}>Sin recepción</small>}
            {r.fecha_especifica && <small style={{ display: 'block' }}>{r.fecha_especifica.split('-').reverse().join('/')}</small>}
            {r.dias ? (
          <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
            {TODOS_DIAS.map(d => (
              <span
                key={d}
                style={{
                  width: 28, height: 22, borderRadius: 4, border: '1px solid',
                  display: 'grid', placeItems: 'center', fontSize: 9.5, fontWeight: 700,
                  borderColor: r.dias.includes(d) ? '#2563EB' : '#e2e8f0',
                  background: r.dias.includes(d) ? '#dbeafe' : '#f8fafc',
                  color: r.dias.includes(d) ? '#1d4ed8' : '#94a3b8'
                }}
              >
                {DIAS_CORTOS[d]}
              </span>
            ))}
          </div>
        ) : (
              !r.fecha_especifica && <span style={{ fontSize: 11.5, color: '#64748b' }}>Todos los días</span>
            )}
          </>
        )}
      </td>
      {!soloConsulta && <td style={{ textAlign: 'center' }}>
        {edit ? (
          <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}>
            <button type="button" className="btn btn-success" style={{ padding: '4px 10px', fontSize: 11 }} disabled={guardando} onClick={guardar}>Guardar</button>
            <button type="button" className="btn btn-secondary" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => r.cliente_id ? setEdit(false) : onCancelarNueva(r.id)}>Cancelar</button>
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}>
            <button type="button" className="btn btn-secondary" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => setEdit(true)}>Editar</button>
            <button
              type="button"
              className="btn btn-danger"
              style={{ padding: '4px 9px', fontSize: 11 }}
              title="Eliminar regla"
              onClick={() => onDelete(r.id)}
            >
              ✕
            </button>
          </div>
        )}
        {edit && error && <small role="alert">{error}</small>}
      </td>}
    </tr>
  )
}

// ── Componente principal ───────────────────────────────────────
export default function Configuracion({ seccionInicial = 'vehiculos' }) {
  const { usuario,puede } = useAuth()
  const operacion=useOperacion()
  const [clientes,setClientes]=useState([])
  const [altaVeh,setAltaVeh]=useState(false)
  const [vehNuevo,setVehNuevo]=useState({codigo_externo:'',placa:'',marca:'',modelo:'',capacidad_kg:1500,capacidad_m3:8,estado_operativo:'DISPONIBLE'})
  const { log }     = useAudit()
  const { toast }   = useToast()

  const [tab, setTab]             = useState(seccionInicial)
  const [vehiculos, setVehs]      = useState([])
  const [reglas, setReglas]       = useState([])
  const [buscarCliente, setBuscarCliente] = useState('')
  const consulta = tab === 'consulta-reglas'
  const reglasActivas = reglas.filter(regla => regla.cliente_id)
  const clientesConReglas = new Set(reglasActivas.map(regla => regla.cliente_id))
  const terminoCliente = normalizarNombre(buscarCliente.trim())
  const clientesSinReglas = consulta && terminoCliente ? clientes.filter(cliente =>
    !clientesConReglas.has(cliente.id) && normalizarNombre(cliente.nombre).includes(terminoCliente)
  ) : []
  const reglasVisibles = consulta
    ? reglasActivas.filter(regla => normalizarNombre(regla.cliente).includes(normalizarNombre(buscarCliente)))
    : reglas
  const [reglaAEliminar, setReglaAEliminar] = useState(null) // ID para ConfirmDialog

  const cargar=async()=>{
    try{
      if(puede('vehiculos'))setVehs((await apiFetch('/vehiculos')).map(vehiculoUI))
      if(puede('clientes')&&puede('restricciones')){
        const [cs,rs]=await Promise.all([apiFetch('/clientes'),apiFetch('/restricciones')]);setClientes(cs)
        const grupos=new Map()
        for(const r of rs){const key=`${r.id_cliente}-${r.fecha_especifica||''}-${r.tipo_restriccion}`;const c=cs.find(c=>c.id===r.id_cliente);if(!c)continue
          if(!grupos.has(key))grupos.set(key,{id:key,cliente_id:c.id,cliente:c.nombre,ids:[],dias:[],ventana:r.hora_inicio?`${r.hora_inicio.slice(0,5)}–${r.hora_fin.slice(0,5)}`:'Todo el día',zona:c.distrito||'—',pedidoRef:c.id,tipo_restriccion:r.tipo_restriccion,fecha_especifica:r.fecha_especifica})
          const g=grupos.get(key);g.ids.push(r.id_restriccion);if(r.dia_semana && g.dias)g.dias.push(r.dia_semana===7?0:r.dia_semana);else g.dias=null
        }
        setReglas([...grupos.values()])
      }
    }catch(e){toast.error(e.message)}
  }
  useEffect(()=>{cargar()},[])
  const saveVeh=async(form)=>{
    try{await apiFetch(`/vehiculos/${form.id}`,{method:'PUT',body:JSON.stringify({codigo_externo:form.codigo_externo,placa:form.placa,marca:form.marca,modelo:form.modelo,capacidad_kg:Number(form.pesoMax)*1000,capacidad_m3:Number(form.volMax),estado_operativo:form.estado,activo:form.activo})});await cargar();await operacion.refresh();toast.success('Vehículo actualizado.')}catch(e){toast.error(e.message)}
  }
  const saveRegla = async form => {
    try {
      const { dias, hora_inicio, hora_fin, tipo_restriccion, fecha_especifica } = form
      await apiFetch(`/clientes/${form.cliente_id}/disponibilidad`, {
        method: 'PUT', body: JSON.stringify({ dias, hora_inicio, hora_fin, tipo_restriccion, fecha_especifica: fecha_especifica || null }),
      })
      await cargar()
      toast.success('Restricciones guardadas.')
      return true
    } catch (e) {
      toast.error(e.message)
      return false
    }
  }
  const solicitarEliminacion=id=>setReglaAEliminar(id)
  const ejecutarEliminacion=async()=>{
    const r=reglas.find(r=>r.id===reglaAEliminar)
    try{for(const id of r.ids||[])await apiFetch(`/restricciones/${id}/desactivar`,{method:'POST'});await cargar();setReglaAEliminar(null);toast.success('Restricciones desactivadas.')}catch(e){toast.error(e.message)}
  }
  const addRegla=()=>setReglas(prev=>[{id:`nueva-${Date.now()}`,cliente_id:null,cliente:'Seleccione cliente',ids:[],ventana:'08:00–15:00',dias:null,zona:'—',tipo_restriccion:'RECIBE'},...prev])
  const crearVeh=async()=>{
    try{await apiFetch('/vehiculos',{method:'POST',body:JSON.stringify(vehNuevo)});setAltaVeh(false);await cargar();await operacion.refresh();toast.success('Vehículo registrado.')}catch(e){toast.error(e.message)}
  }

  const reglaSeleccionada = reglaAEliminar ? reglas.find(r => r.id === reglaAEliminar) : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {altaVeh && <Modal isOpen title="Registrar vehículo" onClose={()=>setAltaVeh(false)}><form onSubmit={e=>{e.preventDefault();crearVeh()}}>{Object.keys(vehNuevo).filter(k=>k!=='estado_operativo').map(k=><label key={k} style={{display:'block',marginBottom:10}}>{k.replaceAll('_',' ')}<input required type={k.startsWith('capacidad')?'number':'text'} min="0.01" step="any" value={vehNuevo[k]} onChange={e=>setVehNuevo(p=>({...p,[k]:k.startsWith('capacidad')?Number(e.target.value):e.target.value}))} style={inputStyle}/></label>)}<button className="btn blue">Guardar vehículo</button></form></Modal>}


      {/* Diálogo destructivo accesible (Heurística #5) */}
      <ConfirmDialog
        isOpen={Boolean(reglaAEliminar)}
        title="¿Eliminar regla de cliente?"
        message={`¿Estás seguro de que deseas eliminar las restricciones para "${reglaSeleccionada?.cliente}"?`}
        consequence="El algoritmo ya no considerará ventanas horarias ni días restringidos para este cliente, pudiendo asignarlo en fechas no hábiles."
        confirmLabel="Eliminar regla"
        cancelLabel="Cancelar"
        isDestructive={true}
        onConfirm={ejecutarEliminacion}
        onCancel={() => setReglaAEliminar(null)}
      />

      <div className="card">
        <nav className="tabs secciones-operacion" aria-label="Secciones de Configuración">
          <button className={tab === 'vehiculos' ? 'on' : ''} aria-pressed={tab === 'vehiculos'} onClick={() => setTab('vehiculos')}>
            Vehículos <span className="cnt">{vehiculos.length}</span>
          </button>
          {puede('clientes') && puede('restricciones') && <>
            <button className={consulta ? 'on' : ''} aria-pressed={consulta} onClick={() => setTab('consulta-reglas')}>
              Consulta de recepción
            </button>
            <button className={tab === 'reglas' ? 'on' : ''} aria-pressed={tab === 'reglas'} onClick={() => setTab('reglas')}>
              Mantenimiento de recepción
            </button>
          </>}
          {puede('usuarios') && <button className={tab==='usuarios'?'on':''} aria-pressed={tab === 'usuarios'} onClick={()=>setTab('usuarios')}>Usuarios y permisos</button>}
        </nav>

        {tab==='usuarios' && <Administracion/>}
        {/* Cabecera de acciones */}
        {tab !== 'usuarios' && <div className="ch">
          {tab === 'vehiculos' && (
            <>
              <div><h3>Maestro de flota de transporte</h3><p>La planificación usa el peso y volumen máximos de cada vehículo.</p></div>
              <button className="btn blue" onClick={()=>setAltaVeh(true)}>Registrar vehículo</button>
            </>
          )}
          {(tab === 'reglas' || consulta) && (
            <>
              <div>
                <h3>{consulta ? 'Consultar condiciones de recepción' : 'Mantener condiciones de recepción'}</h3>
                <p>{consulta ? 'Busca por nombre de cliente y revisa sus condiciones vigentes.' : 'Registra o actualiza los días y horarios comunicados por la vendedora.'}</p>
              </div>
              {!consulta && <div className="btns">
                <button type="button" className="btn btn-primary" onClick={addRegla} style={{ fontSize: 12, padding: '7px 14px' }}>
                  ＋ Nueva regla
                </button>
              </div>}
            </>
          )}
        </div>}

        {/* ── Pestaña Vehículos ── */}
        {tab === 'vehiculos' && (
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th>VEHÍCULO</th>
                  <th>CONDUCTOR ASIGNADO</th>
                  <th className="num">PESO MÁX.</th>
                  <th className="num">VOLUMEN MÁX.</th>
                  <th>ESTADO</th>
                  <th style={{ textAlign: 'center', width: 140 }}>ACCIONES</th>
                </tr>
              </thead>
              <tbody>
                {vehiculos.map(v => <VehiculoRow key={v.id} v={v} onSave={saveVeh} onDelete={async()=>{try{await apiFetch(`/vehiculos/${v.id}/desactivar`,{method:'POST'});await cargar();await operacion.refresh()}catch(e){toast.error(e.message)}}} />)}
              </tbody>
            </table>
          </div>
        )}

        {/* ── Pestaña Reglas ── */}
        {(tab === 'reglas' || consulta) && (
          <>
            {consulta && <div style={{ padding: '12px 16px' }}>
              <input type="search" aria-label="Buscar reglas por nombre de cliente" placeholder="Buscar por nombre de cliente"
                style={{ ...inputStyle, maxWidth: 320 }} value={buscarCliente} onChange={e => setBuscarCliente(e.target.value)} />
            </div>}
            <div className="tw">
              <table>
                <thead>
                  <tr>
                    <th style={{ minWidth: 200 }}>CLIENTE</th>
                    <th style={{ minWidth: 130 }}>VENTANA HORARIA</th>
                    <th style={{ minWidth: 240 }}>DÍAS Y EXCEPCIONES</th>
                    {!consulta && <th style={{ textAlign: 'center', width: 140 }}>ACCIONES</th>}
                  </tr>
                </thead>
                <tbody>
                  {reglasVisibles.map(r => <ReglaRow key={`${tab}-${r.id}`} r={r} clientes={clientes} soloConsulta={consulta} onSave={saveRegla} onDelete={solicitarEliminacion} onCancelarNueva={id => setReglas(actuales => actuales.filter(regla => regla.id !== id))} />)}
                  {clientesSinReglas.map(cliente => <tr key={`sin-regla-${cliente.id}`}>
                    <td>{cliente.nombre}</td><td colSpan={2}>Sin condiciones vigentes</td>
                  </tr>)}
                  {reglasVisibles.length === 0 && clientesSinReglas.length === 0 && (
                    <tr>
                      <td colSpan={consulta ? 3 : 4} className="empty">
                        <b>{consulta && buscarCliente ? 'No hay coincidencias' : 'Sin reglas configuradas'}</b>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="foot">
              <span>{reglasActivas.length} reglas activas</span>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
