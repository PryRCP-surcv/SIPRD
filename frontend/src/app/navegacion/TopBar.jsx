import { useEffect, useState } from 'react'
import { ALMACEN } from '../../compartido/datos/demo/mock'
import {useOperacion} from '../context/OperacionContext'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../../infraestructura/http/cliente'
import Modal from '../../compartido/ui/Modal'
import { motivosEntrega } from '../../modulos/reparto/motivosEntrega'

/**
 * TopBar con visibilidad del estado del sistema (Heurística #1)
 * y acceso directo a la Guía y Atajos (Heurística #10).
 */
export default function TopBar({ titulo, subtitulo, usuario, mostrarFecha = true, onOpenHelp, onVerAlerta,
  menuRef, menuVisible, onCambiarMenu }) {
  const {fecha,setFecha,online}=useOperacion()
  const { logout } = useAuth()
  const [abierto, setAbierto] = useState(false)
  const [consulta, setConsulta] = useState(null)
  const habilitado = Boolean(onVerAlerta)
  const alertas = consulta?.fecha === fecha ? consulta : null
  useEffect(() => {
    if (!habilitado) return
    const controller = new AbortController()
    let cargando = false
    async function cargar() {
      if (cargando) return
      cargando = true
      try {
        const filas = await apiFetch(`/reparto/alertas-entrega?fecha=${fecha}`, { signal: controller.signal })
        if (!controller.signal.aborted) setConsulta({ fecha, filas })
      } catch (error) {
        if (!controller.signal.aborted) setConsulta({ fecha, error: error.message })
      } finally { cargando = false }
    }
    cargar()
    const timer = setInterval(cargar, 15000)
    return () => { clearInterval(timer); controller.abort() }
  }, [fecha, habilitado, abierto])

  const partesNombre = usuario?.nombre ? usuario.nombre.split(' ') : ['Usuario']
  const nombreCorto = partesNombre.length > 1
    ? `${partesNombre[0]} ${partesNombre[1][0]}.`
    : partesNombre[0]

  return (
    <header className="top" role="banner">
      <div className="top-titulo">
        <button ref={menuRef} type="button" className="nav-abrir" onClick={onCambiarMenu}
          aria-expanded={menuVisible} aria-controls="menu-principal" aria-label={menuVisible ? 'Ocultar navegación' : 'Mostrar navegación'}
          title={menuVisible ? 'Ocultar menú' : 'Mostrar menú'}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16M12 9h5m-5 4h5" /></svg>
          {!menuVisible && <span aria-hidden="true">Menú</span>}
        </button>
        <div><h1>{titulo}</h1><p className="sub">{subtitulo}</p></div>
      </div>

      <div className="tools">
        {/* Estado del sistema en vivo (Heurística #1) */}
        <div className={`ctl estado-conexion${online ? '' : ' desconectado'}`}>
          <span className="estado-conexion-punto" aria-hidden="true" />
          {online ? 'En línea' : 'Sin conexión'}
        </div>

        {mostrarFecha && <div className="ctl" title="Fecha operativa">📅 <input aria-label="Fecha operativa" type="date" value={fecha} onChange={e=>{if(e.target.value)setFecha(e.target.value)}} style={{border:0,background:'transparent',font:'inherit',color:'inherit'}}/></div>}
        <div className="ctl ctl-almacen" title="Centro de distribución">📍 {ALMACEN}</div>

        {/* Botón de Ayuda y Heurísticas (Heurística #10) */}
        <button
          type="button"
          className="help-top-btn"
          onClick={onOpenHelp}
          title="Centro de ayuda y atajos (Presiona ?)"
          aria-label="Abrir centro de ayuda y atajos de teclado"
        >
          <span style={{ fontSize: 14 }}>❓</span>
          <span>Ayuda / Atajos</span>
          <kbd className="mini-kbd" style={{ marginLeft: 2 }}>?</kbd>
        </button>

        {/* Notificaciones */}
        {habilitado && <button
          type="button"
          className="bell"
          onClick={() => setAbierto(true)}
          title="Consultar alertas operativas"
          aria-label={`Consultar alertas operativas${alertas?.filas?.length ? ` (${alertas.filas.length})` : ''}`}
          aria-haspopup="dialog"
        >

          <span aria-hidden="true">🔔</span>
          {alertas?.filas?.length > 0 && <span className="bdg" aria-hidden="true">{alertas.filas.length}</span>}
        </button>}

        {/* Perfil */}
        <div className="ctl" title={`${usuario?.nombre ?? 'Usuario'} (${usuario?.titulo ?? ''})`}>
          <span className="av" style={{ width: 24, height: 24, fontSize: 10 }}>{usuario?.iniciales ?? 'U'}</span>
          <span style={{ fontWeight: 600 }}>{nombreCorto}</span>
        </div>
        <button type="button" className="btn out salida-movil" onClick={logout}>Cerrar sesión</button>
      </div>
      {habilitado && abierto && <Modal isOpen title="Alertas de entrega" onClose={() => setAbierto(false)}>
        {!alertas ? <p role="status">Cargando avisos…</p> : alertas.error ? <p role="alert">{alertas.error}</p>
          : alertas.filas.length === 0 ? <p>Sin entregas fallidas registradas en esta jornada.</p>
          : <ul className="alertas-entrega">{alertas.filas.map(aviso => <li key={aviso.id}>
            <div><strong>{aviso.pedido}</strong><br />{motivosEntrega[aviso.motivo] || aviso.motivo}</div>
            <button className="btn out" onClick={() => { setAbierto(false); onVerAlerta({ ...aviso, fecha }) }}>Ver pedido</button>
          </li>)}</ul>}
      </Modal>}
    </header>
  )
}
