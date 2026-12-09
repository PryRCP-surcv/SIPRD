import React, { useMemo, useState, useEffect } from 'react'
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet'
import L from 'leaflet'
import {apiFetch} from '../../infraestructura/http/cliente'
import {useOperacion} from '../../app/context/OperacionContext'
import { hhmm } from '../planificacion/planner'
import { useToast } from '../../app/context/ToastContext'

// Almacén Lurín (Depósito Central Alfa Distribuidores)
const DEPOT_COORDS = [-12.2748, -76.8711]

function obtenerCoordenadas(p) {
  if (p.lat == null || p.lon == null) return null
  const lat = Number(p.lat)
  const lon = Number(p.lon)
  return Number.isFinite(lat) && Number.isFinite(lon) &&
    Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat !== 0 || lon !== 0)
    ? [lat, lon] : null
}

// Distancia máxima para presentar un acceso vial como parte de la parada.
const DISTANCIA_ACCESO_M = 150

// Icono personalizado para el almacén central
const iconoAlmacen = L.divIcon({
  className: 'custom-depot-marker',
  html: `
    <div style="
      background: #0f172a;
      color: #ffffff;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 15px;
      box-shadow: 0 4px 10px rgba(0,0,0,0.35);
      border: 2.5px solid #ffffff;
    ">🏭</div>
  `,
  iconSize: [32, 32],
  iconAnchor: [16, 16],
  popupAnchor: [0, -18]
})

// Creador de iconos numerados por vehículo y parada
function crearIconoParada(numero, color) {
  return L.divIcon({
    className: 'custom-stop-marker',
    html: `
      <div style="
        background: ${color};
        color: #ffffff;
        width: 24px;
        height: 24px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-weight: 700;
        font-size: 11px;
        box-shadow: 0 3px 8px rgba(0,0,0,0.3);
        border: 2px solid #ffffff;
        transition: transform 0.2s;
      ">
        ${numero}
      </div>
    `,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -14]
  })
}

// Componente para reenfocar mapa al cambiar selección
function ControlEnfoque({ centro, zoom, recorrido }) {
  const map = useMap()
  useEffect(() => {
    if (recorrido?.length > 1) map.fitBounds(recorrido, { padding: [40, 52], maxZoom: 15 })
    else map.setView(centro, zoom)
  }, [centro, zoom, recorrido, map])
  return null
}

export default function RouteMap({ plan }) {
  const { toast } = useToast()
  const operacion=useOperacion()
  const [trazados,setTrazados]=useState({})

  const [rutaFiltrada, setRutaFiltrada] = useState(null)
  const [vistaSatelital, setVistaSatelital] = useState(false)
  const [enfoque, setEnfoque] = useState({ centro: [-12.1200, -77.0100], zoom: 11 })

  const rutasProcesadas = useMemo(() => {
    if (!plan || !Array.isArray(plan.rutas)) return []
    return plan.rutas.map((r, rIdx) => {
      const paradasCoords = (r.pedidos || r.paradas || [])
        .map((p, pIdx) => {
          const coords = obtenerCoordenadas(p)
          return {
            ...p,
            secuencia: p.secuencia || p.orden || pIdx + 1,
            coords
          }
        })
        .filter(p => Array.isArray(p.coords) && Number.isFinite(p.coords[0]) && Number.isFinite(p.coords[1]))

      // Ruta completa: Sale de Lurín, recorre paradas y retorna a Lurín
      const polylineCoords = [
        DEPOT_COORDS,
        ...paradasCoords.map(p => p.coords),
        DEPOT_COORDS
      ].filter(c => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]))

      return {
        ...r,
        paradasCoords,
        polylineCoords
      }
    })
  }, [plan])

  const seleccionada = rutasProcesadas.find(r => String(r.id) === rutaFiltrada)
  const rutasVisibles = seleccionada ? [seleccionada] : rutasProcesadas
  const planId = plan?.id
  const solicitudes = JSON.stringify(rutasVisibles.map(r => [
    r.id,
    r.paradasCoords.map(p => p.coords),
    r.plan_id ?? planId,
  ]))
  useEffect(() => {
    const controller = new AbortController()
    setTrazados({})
    for (const [id, paradas, idPlanRuta] of JSON.parse(solicitudes)) {
      if (!paradas.length) continue
      const request = idPlanRuta
        ? apiFetch(`/planificaciones/${idPlanRuta}/rutas/${id}/trazado`, { signal: controller.signal })
        : apiFetch('/planificaciones/trazado-previo', {
          method: 'POST', body: JSON.stringify({ paradas }), signal: controller.signal,
        })
      request.then(resultado => {
        if (!controller.signal.aborted) setTrazados(actuales => ({ ...actuales, [id]: resultado }))
      }).catch(() => {
        if (!controller.signal.aborted) setTrazados(actuales => ({ ...actuales, [id]: { fuente: 'no disponible' } }))
      })
    }
    return () => controller.abort()
  }, [planId, solicitudes])

  const recorrido = seleccionada && (trazados[seleccionada.id]?.coordenadas || seleccionada.polylineCoords)
  const cargando = rutasVisibles.some(r => r.paradasCoords.length && !trazados[r.id])
  const sinTrazadoVial = rutasVisibles.some(r => trazados[r.id] && trazados[r.id].fuente !== 'OSRM')
  const accesosLejanos = rutasVisibles.reduce((total, r) => total + (
    trazados[r.id]?.accesos?.filter(a => a.distancia_m > DISTANCIA_ACCESO_M).length || 0
  ), 0)
  const sinCoordenadas = rutasVisibles.reduce((total, r) =>
    total + (r.pedidos || r.paradas || []).length - r.paradasCoords.length, 0)

  const centrarAlmacen = () => {
    setRutaFiltrada(null)
    setEnfoque({ centro: DEPOT_COORDS, zoom: 13 })
    toast.info('Mapa enfocado en Almacén Lurín.')
  }

  const centrarLima = () => {
    setRutaFiltrada(null)
    setEnfoque({ centro: [-12.1200, -77.0100], zoom: 11 })
    toast.info('Vista general de Lima Metropolitana.')
  }

  return (
    <div className="card maph" style={{ position: 'relative', overflow: 'hidden', minHeight: 460 }}>
      {/* Barra superior de controles del mapa */}
      <div style={{
        position: 'absolute',
        top: 12,
        left: 48,
        right: 12,
        zIndex: 1000,
        display: 'flex',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 6,
        alignItems: 'center',
        background: 'rgba(255, 255, 255, 0.94)',
        backdropFilter: 'blur(8px)',
        padding: '8px 14px',
        borderRadius: 10,
        boxShadow: '0 4px 14px rgba(0,0,0,0.08)',
        fontSize: 12,
        fontWeight: 500,
        color: '#1e293b'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{
            display: 'inline-block',
            width: 9,
            height: 9,
            borderRadius: '50%',
            background: '#16a34a',
            boxShadow: '0 0 6px #16a34a'
          }} />
          <span><strong>Mapa de rutas</strong> · {rutasVisibles.length} de {rutasProcesadas.length}</span>
        </div>

        <select aria-label="Vehículo en el mapa" value={seleccionada ? String(seleccionada.id) : ''}
          onChange={e => setRutaFiltrada(e.target.value || null)}>
          <option value="">Todas las rutas</option>
          {rutasProcesadas.map(r => <option key={r.id} value={r.id}>
            {r.vehiculo?.placa || r.id} · {r.zona || r.id}
          </option>)}
        </select>
        {(cargando || sinTrazadoVial) && <small role="status">
          {cargando ? 'Cargando trazado vial…' : 'Trazado vial no disponible · se muestran las paradas'}
        </small>}

        {accesosLejanos > 0 && <small role="status">{accesosLejanos} paradas con vía a más de 150 m. Revisa sus coordenadas.</small>}
        {sinCoordenadas > 0 && <small role="status">{sinCoordenadas} paradas sin coordenadas válidas.</small>}
        <div className="mapa-acciones">
          <button
            type="button"
            className="btn out"
            onClick={centrarLima}
          >
            🗺️ Todo Lima
          </button>
          <button
            type="button"
            className="btn out"
            onClick={centrarAlmacen}
          >
            🏭 Almacén
          </button>
          <button
            type="button"
            className="btn out"
            aria-pressed={vistaSatelital}
            onClick={() => setVistaSatelital(!vistaSatelital)}
          >
            {vistaSatelital ? '🗺️ Mapa' : '🛰️ Satélite'}
          </button>
        </div>
      </div>

      {/* Mapa interactivo Leaflet real */}
      <MapContainer
        center={enfoque.centro}
        zoom={enfoque.zoom}
        style={{ width: '100%', height: '460px', borderRadius: 11 }}
        scrollWheelZoom={true}
      >
        <ControlEnfoque centro={enfoque.centro} zoom={enfoque.zoom} recorrido={recorrido} />

        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url={
            vistaSatelital
              ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
              : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
          }
        />

        {/* Marcador del Almacén Lurín */}
        <Marker position={DEPOT_COORDS} icon={iconoAlmacen}>
          <Popup>
            <div style={{ fontSize: 12 }}>
              <strong style={{ fontSize: 13, color: '#0f172a' }}>🏭 Almacén Central Lurín</strong>
              <div style={{ color: '#64748b', marginTop: 4 }}>Punto de partida y retorno de la flota</div>
              <div style={{ marginTop: 6, fontWeight: 600 }}>Horario de salida: 07:30</div>
            </div>
          </Popup>
        </Marker>

        {/* Trazado y paradas de cada ruta */}
        {rutasVisibles.map((r) => (
          <React.Fragment key={r.id}>
            {/* Polilínea de la ruta */}
             {trazados[r.id]?.fuente === 'OSRM' && <Polyline
              positions={trazados[r.id].coordenadas}
              pathOptions={{
                color: r.color,
                weight: seleccionada ? 5 : 3.5,
                opacity: 0.88,
              }}
            />}

            {/* Paradas de la ruta */}
            {r.paradasCoords.map((p, indice) => (
              <Marker
                key={`${r.id}-${p.id}-${p.secuencia}`}
                position={p.coords}
                icon={crearIconoParada(p.secuencia, r.color)}
              >
                <Popup>
                  {trazados[r.id]?.accesos?.[indice]?.distancia_m > DISTANCIA_ACCESO_M &&
                    <p style={{ color: '#92400e' }}>
                      Vía encontrada a {Math.round(trazados[r.id].accesos[indice].distancia_m)} m. Verifica la ubicación de entrega.
                    </p>}
                  <div style={{ fontSize: 12, minWidth: 190, lineHeight: 1.4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <span style={{
                        background: r.color,
                        color: '#fff',
                        fontWeight: 700,
                        fontSize: 10,
                        padding: '2px 6px',
                        borderRadius: 4
                      }}>
                        {r.id} · Parada #{p.secuencia}
                      </span>
                      <span style={{ fontSize: 11, color: '#64748b', fontWeight: 600 }}>
                        {p.id}
                      </span>
                    </div>

                    <strong style={{ fontSize: 13, color: '#1e293b', display: 'block', marginBottom: 4 }}>
                      {p.cliente}
                    </strong>

                    <div style={{ color: '#475569', fontSize: 11 }}>
                      📍 {p.dir || p.direccion || 'Lima'} ({p.dist || p.distrito || 'Metropolitana'})
                    </div>

                    <div style={{
                      marginTop: 6,
                      paddingTop: 6,
                      borderTop: '1px solid #e2e8f0',
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 4,
                      fontSize: 11
                    }}>
                      <div>⚖️ <strong>{p.peso || p.peso_kg || 0} kg</strong></div>
                      <div>📦 <strong>{p.vol || p.volumen_m3 || 0} m³</strong></div>
                      <div>💰 <strong>S/ {p.importe || p.importe_total || 0}</strong></div>
                      <div>⏱️ <strong>{p.ventana || 'Todo el día'}</strong></div>
                    </div>
                  </div>
                </Popup>
              </Marker>
            ))}
          </React.Fragment>
        ))}
      </MapContainer>

      {/* Leyenda interactiva de rutas y filtrado */}
      <div className="legend" style={{
        position: 'absolute',
        bottom: 12,
        left: 12,
        zIndex: 1000,
        background: 'rgba(255, 255, 255, 0.94)',
        backdropFilter: 'blur(8px)',
        padding: '10px 14px',
        borderRadius: 10,
        boxShadow: '0 4px 14px rgba(0,0,0,0.1)',
        maxHeight: 180,
        overflowY: 'auto'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <b style={{ fontSize: 11, color: '#334155' }}>Filtrar Rutas del Escenario</b>
          {rutaFiltrada && (
            <button
              type="button"
              onClick={() => setRutaFiltrada(null)}
              style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: 10.5, cursor: 'pointer', fontWeight: 600 }}
            >
              Ver todas
            </button>
          )}
        </div>

        {rutasProcesadas.map((r) => {
          const activa = rutaFiltrada === String(r.id)
          return (
            <button
              type="button"
              key={r.id}
              aria-pressed={activa}
              onClick={() => setRutaFiltrada(activa ? null : String(r.id))}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '4px 6px',
                borderRadius: 6,
                cursor: 'pointer',
                background: activa ? 'rgba(37, 99, 235, 0.12)' : 'transparent',
                fontWeight: activa ? 700 : 500,
                fontSize: 11,
                color: '#1e293b',
                transition: 'background 0.15s'
              }}
            >
              <span className="sw" style={{ background: r.color, width: 12, height: 12, borderRadius: 3 }} />
              <span>{r.id} ({r.vehiculo?.placa || `V${r.id_vehiculo || ''}`})</span>
              <span style={{ color: '#64748b', fontSize: 10 }}>· {r.pedidos?.length || 0} paradas · {hhmm(r.minutos || 0)}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
