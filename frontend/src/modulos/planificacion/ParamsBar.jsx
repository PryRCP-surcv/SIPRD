import {useOperacion} from '../../app/context/OperacionContext'
import {useState,useEffect} from 'react'
import {apiFetch} from '../../infraestructura/http/cliente'

export default function ParamsBar({ criterio, setCriterio, turno, setTurno, jornadaMax, setJornadaMax, onEditarReglas }) {
  const {fecha,setFecha,plan}=useOperacion()
  const [cantidad,setCantidad]=useState(0)
  useEffect(()=>{apiFetch('/restricciones').then(r=>setCantidad(r.length)).catch(()=>{})},[])
  return (
    <div className="card">
      <div className="params">
        <div>
          <label className="lbl" htmlFor="fecha-planificacion">Fecha de reparto</label>
          <input id="fecha-planificacion" className="fld fecha-planificacion" type="date" value={fecha}
            onChange={e => { if (e.target.value) setFecha(e.target.value) }} />
        </div>

        <div>
          <span className="lbl">Salida del almacén</span>
          <div className="fld">{turno==='dia'?'07:30':'15:00'} <span style={{ color: '#94A3B8' }}>🕐</span></div>
        </div>

        <div>
          <span className="lbl">Jornada máxima</span>
          <div className="fld">
            <select
              value={jornadaMax}
              onChange={(e) => setJornadaMax(Number(e.target.value))}
              style={{ border: 0, font: 'inherit', background: 'none', width: '100%', cursor: 'pointer' }}
            >
              <option value={7}>7 h 00 m</option>
              <option value={8}>8 h 00 m</option>

            </select>
          </div>
        </div>

        <div>
          <span className="lbl">Criterio</span>
          <div className="seg">
            <button className={criterio === 'jornada' ? 'on' : ''} onClick={() => setCriterio('jornada')}>
              Balancear jornada
            </button>
            <button className={criterio === 'distancia' ? 'on' : ''} onClick={() => setCriterio('distancia')}>
              Menor distancia
            </button>
          </div>
        </div>

        <div>
          <span className="lbl">Turno</span>
          <div className="seg g">
            <button className={turno === 'dia' ? 'on' : ''} onClick={() => setTurno('dia')}>Día</button>
            <button className={turno === 'noche' ? 'on' : ''} onClick={() => setTurno('noche')}>Noche</button>
          </div>
        </div>

        <div>
          <span className="lbl">Reglas por cliente</span>
          <div className="fld">
            <span>{cantidad} activas</span>
            <button
              type="button"
              onClick={onEditarReglas}
              style={{ color: 'var(--blue)', fontWeight: 600, background: 'none', border: 0, cursor: 'pointer', padding: 0 }}
              title="Ir a configuración de reglas por cliente"
            >
              Editar
            </button>
          </div>
        </div>

        <div className="matrix">
          <b>Matriz de la planificación</b>
          <i><span className="ok" />{plan?.resultado?.fuente_distancias || 'Disponible al calcular'}</i>
        </div>
      </div>
    </div>
  )
}
