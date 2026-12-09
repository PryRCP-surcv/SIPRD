"""Datos sintéticos idempotentes para una jornada de seis vehículos.
Ejecutar desde la raíz: python -m backend.scripts.preparar_demo_zonas [--fecha AAAA-MM-DD]
Solo actualiza ubicaciones de pedidos sintéticos abiertos; los códigos DEMO6 identifican la demostración.
"""

import argparse, os
from datetime import date, datetime, timedelta
from random import Random
from zoneinfo import ZoneInfo
from decimal import Decimal
import psycopg
from dotenv import load_dotenv
from backend.app.core.seguridad import hash_contrasena

load_dotenv()
parser = argparse.ArgumentParser()
parser.add_argument(
    "--fecha",
    type=date.fromisoformat,
    default=datetime.now(ZoneInfo("America/Lima")).date(),
)
parser.add_argument(
    "--carga", nargs=4, type=int, metavar=("NORTE", "SUR", "ESTE", "CENTRO"),
    default=[24, 24, 12, 12], help="Cantidad de pedidos por zona.",
)
parser.add_argument("--noviembre", action="store_true", help="Completa las jornadas de noviembre hasta --fecha.")
args = parser.parse_args()
if args.noviembre and args.fecha.month != 11:
    parser.error("--noviembre requiere una fecha de noviembre.")
if any(not 0 <= n <= maximo for n, maximo in zip(args.carga, (24, 24, 12, 12))):
    parser.error("Use entre 0 y 24 para norte/sur y entre 0 y 12 para este/centro.")
url = os.getenv("DATABASE_URL_DIRECT") or os.getenv("DATABASE_URL")
if not url:
    raise SystemExit("Configure DATABASE_URL")
url = url.replace("postgresql+asyncpg://", "postgresql://").replace(
    "postgresql+psycopg://", "postgresql://"
)
with psycopg.connect(url) as con:
    with con.cursor() as c:
        for name, rol in [
            ("asistente", "ASISTENTE_DISTRIBUCION"),
            ("jefe", "JEFE_DISTRIBUCION"),
            ("tesoreria", "TESORERIA"),
            ("admin", "ADMINISTRADOR"),
        ]:
            c.execute(
                "INSERT INTO siprd.usuarios(id_rol,nombres,apellidos,correo,nombre_usuario,password_hash) SELECT id_rol,%s,'Demostración',%s,%s,%s FROM siprd.roles WHERE nombre=%s ON CONFLICT(correo) DO NOTHING",
                (
                    name.capitalize(),
                    f"demo6.{name}@siprd.example",
                    f"demo.{name}",
                    hash_contrasena("SiprdDemo2026!"),
                    rol,
                ),
            )
        for i in range(1, 7):
            c.execute(
                "INSERT INTO siprd.vehiculos(codigo_externo,placa,marca,modelo,capacidad_kg,capacidad_m3,estado_operativo) VALUES (%s,%s,'DEMO','Reparto urbano',1500,8,'DISPONIBLE') ON CONFLICT(codigo_externo) DO NOTHING",
                (f"DEMO6-V{i}", f"FIC-{i:03}"),
            )
        c.executemany(
            """INSERT INTO siprd.vehiculos
               (codigo_externo,placa,marca,modelo,capacidad_kg,capacidad_m3,estado_operativo)
               VALUES (%s,%s,%s,%s,%s,%s,'DISPONIBLE')
               ON CONFLICT(codigo_externo) DO NOTHING""",
            [
                ("EXT-DEMO-01", "EXT-001", "Hyundai", "H100", 1500, 8),
                ("EXT-DEMO-02", "EXT-002", "Kia", "K2500", 1650, 10),
                ("EXT-DEMO-03", "EXT-003", "Isuzu", "NQR", 2100, 13),
            ],
        )
        from motor.motor.zonas import zona_de

        # Referencias urbanas aproximadas. Los locales y pedidos son ficticios.
        sectores = {
            "NORTE": [("Los Olivos", -11.974, -77.075), ("Independencia", -11.996, -77.052),
                      ("Comas", -11.944, -77.052), ("San Martín de Porres", -12.006, -77.093)],
            "SUR": [("Villa El Salvador", -12.215, -76.942), ("Villa María del Triunfo", -12.171, -76.936),
                    ("Lurín", -12.267, -76.876), ("Pachacámac", -12.228, -76.858)],
            "ESTE": [("Ate", -12.031, -76.918), ("Santa Anita", -12.054, -76.965),
                     ("La Molina", -12.078, -76.931), ("Huaycán", -12.015, -76.826)],
            "CENTRO": [("Breña", -12.059, -77.054), ("Jesús María", -12.078, -77.043),
                       ("Lince", -12.086, -77.034), ("La Victoria", -12.071, -77.011),
                       ("Pueblo Libre", -12.075, -77.064), ("Surquillo", -12.115, -77.011)],
        }
        perfiles = {
            3: (9, 10, 9, 0),
            4: (10, 11, 10, 11),
            5: (19, 10, 10, 11),
            6: (19, 19, 10, 11),
            7: (19, 19, 19, 11),
        }
        patron = (4, 5, 4, 5, 4, 5, 3, 4, 5, 6, 4, 5, 4, 3)
        primera = args.fecha.replace(day=1) if args.noviembre else args.fecha
        for dia in (primera + timedelta(days=d) for d in range((args.fecha - primera).days + 1)):
            objetivo = {18: 6, 24: 7, 28: 5}.get(dia.day, patron[(dia.day - 1) % len(patron)])
            carga = perfiles[objetivo] if args.noviembre else args.carga
            for (zona, barrios), n in zip(sectores.items(), carga):
                # Conserva los pedidos sintéticos previos de esta jornada.
                c.execute(
                    "SELECT count(*) FROM siprd.pedidos WHERE fecha_programada=%s AND origen='DEMO_ZONAS' AND codigo_externo LIKE %s",
                    (dia, f"DEMO6-{zona}-%"),
                )
                for i in range(max(n, c.fetchone()[0])):
                    code = f"DEMO6-{zona}-{i + 1:02}"
                    distrito, lat, lon = barrios[(i * 5 + i // len(barrios)) % len(barrios)]
                    rng = Random(code)
                    y = round(lat + rng.uniform(-0.007, 0.007), 6)
                    x = round(lon + rng.uniform(-0.007, 0.007), 6)
                    assert zona_de(y, x) == zona, (code, y, x)
                    direccion = f"Local de demostración {i + 1:02} · {distrito}"
                    c.execute(
                        """INSERT INTO siprd.clientes(codigo_externo,razon_social,direccion,distrito,provincia,latitud,longitud)
                           VALUES (%s,%s,%s,%s,'Lima',%s,%s)
                           ON CONFLICT(codigo_externo) DO UPDATE SET
                           latitud=excluded.latitud,longitud=excluded.longitud,
                           direccion=excluded.direccion,distrito=excluded.distrito
                           RETURNING id_cliente""",
                        (code, f"Cliente ficticio {zona} {i + 1:02}", direccion, distrito, y, x),
                    )
                    cliente = c.fetchone()[0]
                    c.execute(
                        """INSERT INTO siprd.restricciones_cliente(id_cliente,tipo_restriccion,hora_inicio,hora_fin,observacion)
                           SELECT %s,'VENTANA_HORARIA','08:00','15:00','Horario de recepción de demostración'
                           WHERE NOT EXISTS (SELECT 1 FROM siprd.restricciones_cliente
                           WHERE id_cliente=%s AND observacion='Horario de recepción de demostración')""",
                        (cliente, cliente),
                    )
                    c.execute(
                        """INSERT INTO siprd.pedidos(codigo_externo,id_cliente,fecha_pedido,fecha_programada,
                           peso_kg,volumen_m3,importe_total,estado,habilitado_despacho,origen,latitud_entrega,longitud_entrega)
                           VALUES (%s,%s,%s::date + time '07:00',%s,%s,%s,%s,'PENDIENTE',true,'DEMO_ZONAS',%s,%s)
                           ON CONFLICT(codigo_externo) DO UPDATE SET
                           latitud_entrega=excluded.latitud_entrega,longitud_entrega=excluded.longitud_entrega
                           WHERE siprd.pedidos.origen='DEMO_ZONAS' AND siprd.pedidos.estado='PENDIENTE'
                           AND siprd.pedidos.cierre_financiero IS NULL""",
                        (f"{code}-{dia}", cliente, dia, dia, rng.randint(120, 132),
                         Decimal(rng.randint(30, 55)) / 100, Decimal("120") + i * 5, y, x),
                    )
            print(f"{dia}: pedidos sintéticos preparados")
