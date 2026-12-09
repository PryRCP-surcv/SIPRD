# Checklist de cierre de SIPRD

Aplica a Integrador II y Herramientas de Desarrollo Profesional TIC. La línea base conserva los siete RF y nueve RNF. En RF-PLAN-02 se usa «jornada seleccionada». La preparación con anticipación se comprueba en CP-03 y CP-04.

Marcar cada tarea cuando exista un resultado verificable. Al cerrarla, anotar fecha, versión, entorno y enlace a la evidencia al pie de la tarea. Una prueba local acredita el entorno probado.

## Evidencia disponible

- [x] Sitio [publicado por HTTPS](https://siprd.net.pe/) con Nginx y systemd. El [endpoint de disponibilidad](https://siprd.net.pe/listo) confirmó la conexión a la base.
- [x] Consulta y mantenimiento de condiciones de recepción separados y comprobados en la web.
- [x] Tanteo con seis vehículos propios y selección explícita de externos comprobados en la web.
- [x] Pruebas previas en copia local de comprobantes, liquidación, enlace vencido, recuperación de una evidencia y pago demo sin doble aplicación. Ver [registro histórico de verificación](RF_IMPLEMENTACION.md).

## 1. Planificación de jornadas e historial

- [ ] Identificar la versión candidata y preparar en QA pedidos habilitados para la jornada siguiente.
- [x] Reproducir por API el recorrido de cálculo, borrador, confirmación y acceso de Reparto vigente. El 06/12/2026 se confirmó el plan del 07/12 en PostgreSQL local con pedidos sintéticos. La API de pedidos ahora expone la habilitación para despacho. El ejercicio usó la estimación geográfica y una muestra viable.
- [ ] Asegurar que Distribución pueda consultar o cargar los pedidos de la jornada seleccionada y distinguir una jornada vacía de otra con pedidos sin habilitar.
- [ ] Probar fecha, flota propia y externa, capacidad, coordenadas, zona y ventanas de recepción. Verificar el motivo de cada pedido excluido (CP-03).
- [ ] Guardar y volver a abrir el borrador. Mostrar versión, responsable y fecha. Verificar reasignación, recálculo, rechazo de ajustes inviables y confirmación (CP-04).
- [x] Verificar que confirmar otra jornada preserve el PIN y la ruta de la jornada vigente. **QA local, 06/12/2026:** el PIN, la sesión y la ruta del 06/12 siguieron vigentes tras confirmar el 07/12. Al simular las 00:00:03 del 07/12 en el servicio de accesos, la consulta generó el acceso de la nueva jornada, el ingreso por placa devolvió la ruta confirmada y la sesión anterior recibió HTTP 401.
- [x] Dejar el historial en solo lectura en la interfaz y en la API. **QA local, 06/12/2026:** Chrome cargó la jornada del 26/11, el detalle, los mosaicos y los marcadores del mapa sin controles de edición. La API aceptó la lectura y rechazó creación, confirmación, ajuste, reasignación y bloqueo históricos con HTTP 409. También se comprobó el enlace de Algoritmo a Rutas.
- [x] Preparar las dos próximas jornadas de demostración en producción. **06/12/2026.** La vista previa por API con trayectos de OSRM asignó los 42 pedidos sintéticos del 07/12 a cuatro rutas y los 51 del 08/12 a cinco rutas. Las propuestas quedaron disponibles para revisión por Distribución.

## 2. Resultados de entrega

**RF-PLAN-03 — Registro, actualización y seguimiento de la planificación.** El sistema deberá permitir al asistente de Distribución guardar y ajustar una propuesta, recalcular su impacto, confirmar una planificación factible y consultar las rutas por vehículo y versión. Cuando Reparto registre una entrega fallida en una ruta confirmada, el sistema deberá mostrar al asistente y al jefe de Distribución un aviso con el código del pedido y el motivo. Desde el aviso, ambos roles podrán abrir el detalle del intento y consultar el resultado del pedido.

**Criterio de aceptación.** Al registrar una entrega fallida, el aviso aparece en la campana de la jornada en ambas sesiones de Distribución. Al seleccionar «Ver pedido», se muestra el pedido correspondiente con el motivo, la observación y la hora registrados.

- [x] Implementar y publicar la alerta interna de entrega fallida. **06/12/2026.** En Docker QA se registró una incidencia y se comprobó la navegación al pedido en Chrome como asistente y jefe. En producción se verificaron el inicio de sesión y la campana de ambos roles por HTTPS, y el rechazo del endpoint al consultarlo como Tesorería. El [cuadro de siete RF](RF_SIPRD_7_Requisitos.svg) conserva el código RF-PLAN-03.

- [x] Agregar en Reparto un selector de motivos de entrega fallida. Conservar motivo, observación, autor y hora.
- [x] Distinguir entrega exitosa, intento fallido, en camino y parada sin resultado.
- [x] Crear la consulta compartida de Resultados de entrega para Asistente y Jefe. Filtrar por jornada, ruta, repartidor y resultado.
- [x] Integrar el historial dentro de **Rutas**. Al seleccionar una fecha pasada, Distribución consulta el resumen de la jornada, los vehículos, las paradas ordenadas, el mapa y el detalle del pedido con incidencias y evidencias. Los datos de demostración se identifican en el detalle del pedido y de la fotografía.
- [x] Preparar desde el 01/11/2026 hasta el 05/12/2026 para la demostración. En producción se verificaron 35 jornadas con al menos un éxito con evidencia y un fallo con motivo. La fotografía recreada se reutiliza con la leyenda de demostración. Chrome verificó el recorrido completo para Asistente y Jefe, incluida una pantalla de 390 px.
- [x] Mostrar primero el resumen de vehículos en las fechas históricas. El resumen incluye avance, resultados, duración y distancia estimadas. Desde cada ruta se abre la secuencia de pedidos y se sincroniza el mapa. La consulta permanece dentro de **Rutas**.
- [x] Probar permisos, conteo sin duplicados después de replanificar y separación entre resultado físico y liquidación del efectivo (CP-04).

**QA local, 06/12/2026.** Chrome mostró la consulta en [Rutas](../frontend/src/modulos/rutas/ResultadosEntrega.jsx) y permitió usar el selector de [Reparto](../frontend/src/modulos/reparto/Reparto.jsx) a 390 px. En PostgreSQL de QA, el [servicio de resultados](../backend/app/negocio/reparto.py) devolvió los cuatro estados y registró una entrega exitosa con evidencia y sin cobro. La API devolvió los mismos datos a Asistente y Jefe y respondió HTTP 403 a Reparto, Tesorería y Administración. Al confirmar una replanificación por API, se verificaron dos paradas para el pedido fallido y una sola fila de resultado que conservó el motivo, autor y hora. Verificación realizada sobre la copia local de trabajo.

## 3. Recepción, cobros y portal

- [x] La vigencia se controla con el estado activo. En el formulario se registran días de la semana y franjas horarias. El cálculo aplica las reglas activas que corresponden a la jornada. Las excepciones por fecha ya almacenadas conservan su aplicación para ese día.
- [x] Registrar y auditar cambios de recepción. En QA se guardó una franja fuera de la jornada, se comprobó que el motor la excluye y que el detalle del plan confirmado conservó sus datos (CP-01).
- [x] Probar en Chrome la búsqueda con coincidencias, sin coincidencias y cliente sin condiciones vigentes (CP-02).
- [x] Confirmación interna firmada del pago simulado con referencia, importe, moneda PEN y cuenta de prueba. En QA local se comprobó aprobación, rechazo, firma inválida y repetición sin duplicar el cobro (CP-05).
- [x] Comprobar una fila de seguimiento por pedido. En QA Docker se cotejaron identificadores y totales entre movimientos y Excel con el filtro de pedido y con el filtro de efectivo conforme (CP-06).
- [x] Probar arqueo conforme y con diferencia, observación y responsable. El efectivo conforme coincidió con el total liquidado. La observación de una diferencia y su responsable quedaron registrados en auditoría (CP-06).
- [ ] Probar en celular físico el enlace y QR, alcance de un solo pedido, estado, ETA, saldo actualizado y rechazo de enlaces alterados o vencidos (CP-07).

**QA local, 06/12/2026.** Por API, el portal mostró el pedido autorizado, su estado, ETA y saldo, y rechazó enlaces alterados y vencidos. Se simuló el pago y se comprobó el saldo en cero. Tesorería registró un arqueo con diferencia y observación y luego un arqueo conforme. El Excel filtrado abrió con un movimiento del pedido probado y su hoja de totales. La prueba de cámara en celular físico queda pendiente.

## 4. Validación de los nueve RNF

- [ ] **RNF-01 Rendimiento.** Medir cinco corridas con hasta 200 pedidos frente a 30 s por corrida. Medir aparte P95 y errores con 100 consultas por nivel de concurrencia.
- [ ] **RNF-02 Seguridad.** Ejecutar la matriz de roles y permisos, pedido ajeno, placa/PIN, enlaces y notificación de pago inválida. Identificar cuentas y datos de QA.
- [ ] **RNF-03 Disponibilidad.** Medir cada minuto durante cinco jornadas y contrastar con la meta académica de 99 %. Guardar dashboard, alerta controlada y notificación recibida.
- [ ] **RNF-04 Usabilidad.** Ejecutar el guion con cinco participantes y comprobar si cuatro terminan sin ayuda. Probar a 360 px, con teclado, cámara y desplazamiento.
- [ ] **RNF-05 Mantenibilidad.** Identificar la candidata por commit o etiqueta, automatizar compilación y pruebas y verificar la regresión tras un cambio controlado.
- [ ] **RNF-06 Integridad.** Verificar reasignación sin duplicados, pago idempotente y concordancia entre saldo, liquidación y Excel.
- [ ] **RNF-07 Recuperación.** Automatizar y verificar respaldos cifrados fuera del Droplet de base, adjuntos y configuración recuperable. Restaurar en un entorno alternativo, comprobar vínculos e integridad, medir RTO y RPO y contrastar con 4 h y 24 h.
- [ ] **RNF-08 Fallos externos.** Probar timeout, respuesta inválida y caída de OSRM o del canal de pago. Alinear estado y ETA con la contingencia documentada.
- [ ] **RNF-09 Auditoría.** Comprobar actor, fecha, acción, registro y resultado. En el pago automático, identificar quién lo inició y que el sistema registró la confirmación.

### Primer corte de QA del 06/12/2026

- [x] Medir latencia de la consulta de resultados en QA local. P95 de 13.4, 82.3, 208.8 y 567.2 ms con concurrencias de 1, 5, 10 y 20. Cero errores en 100 solicitudes por nivel.
- [x] Ejecutar cinco corridas del motor aislado con 200 pedidos sintéticos. El rango fue de 0.551 a 0.788 s. Cada corrida asignó 100 pedidos y reportó los otros 100 sin asignar. Falta medir el recorrido completo por API con 200 pedidos, incluida la matriz vial.
- [x] Verificar permisos de resultados con Asistente, Jefe, Tesorería, Administración, Reparto y sin sesión. Se verificó además el rechazo del PIN incorrecto y del aviso con firma inválida en el manejador local configurado para la prueba.
- [x] Iniciar el sondeo HTTPS de disponibilidad. La primera muestra respondió 200 con base conectada. El proceso local registra cada minuto mientras la sesión y el equipo siguen activos. Falta completar las cinco jornadas y evidenciar una alerta con su notificación.
- [x] Forzar timeout, error de conexión y JSON nulo en OSRM. El cálculo devolvió estimación geográfica y el mapa devolvió línea de referencia en cada caso.
- [x] Verificar en PostgreSQL de QA la auditoría del pago simulado y su enlace con el cobro. Se comprobaron emisor, fecha, operación, estado confirmado, moneda y cuenta de prueba.

## 5. Despliegue y entrega para ambos cursos

- [x] Construir y arrancar la copia de trabajo en Docker QA. Se comprobó el frontend HTTP 200, `/listo` con PostgreSQL conectado y el archivo de prueba presente tras recrear el contenedor. La imagen se identifica por SHA-256 en la [evidencia de Docker](EVIDENCIA_DOCKER_QA.txt).
- [ ] Registrar la URL pública, arquitectura y versión desplegada. Adjuntar evidencia diferenciada del entorno con Docker.
- [ ] Adjuntar un log real saneado, tiempos medidos y una traza correlacionada de una solicitud.
- [ ] Documentar el entorno alternativo de recuperación, la justificación de RTO/RPO, la programación de respaldos y el resultado medido del simulacro.
- [ ] Actualizar informe, especificación, matriz y criterios CP-03/04. Vincular cada evidencia a su RF o RNF y reflejar el estado real de conformidades.
- [ ] Actualizar el Canva de Herramientas TIC con la evidencia del mismo sistema y revisar el guion de demostración.

### Segundo corte de QA del 06/12/2026

- [x] Preparar la ejecución automática de pruebas del backend y frontend y la compilación del frontend en [GitHub Actions](../.github/workflows/qa.yml). En local pasaron 23 pruebas del backend y 24 del frontend. Queda identificar el commit candidato y comprobar la ejecución en GitHub.
- [x] Hacer el simulacro local de respaldo cifrado y restauración en otra base. Coincidieron los conteos y el SHA-256 del adjunto disponible. El [plan de recuperación](DESPLIEGUE_Y_RECUPERACION.md) registra los tiempos y la verificación pendiente del respaldo externo.
- [x] Capturar una solicitud real en Docker QA con HTTP 200, tiempo de respuesta y el mismo `X-Request-ID` en la respuesta y el log estructurado. Queda la traza de etapas internas.
- [x] Verificar 24 muestras iniciales consecutivas de disponibilidad pública con base conectada. El sondeo de cinco jornadas sigue en curso.

### Tercer corte de QA del 06/12/2026

- [x] En Docker QA, ejecutar cinco previsualizaciones por API con 200 pedidos sintéticos. Tiempos de 2.672, 2.540, 9.108, 2.193 y 4.953 s. Las cinco usaron estimación geográfica, con 129 pedidos asignados y 71 sin asignar. Falta repetir con matriz vial OSRM disponible.
- [x] Probar que el adaptador de Mercado Pago responde HTTP 502 ante espera agotada, fallo de conexión y respuesta inválida, mediante fallos simulados. Queda comprobar el flujo de recuperación de una operación en sandbox.
- [x] Capturar las etapas de consulta de usuarios y pagos y la respuesta HTTP bajo el mismo identificador en [la traza de QA Docker](EVIDENCIA_DOCKER_QA.txt).
- [x] Verificar la navegación actualizada en Chrome. En producción se comprobó que ocultar el menú libera el ancho en escritorio y que la elección persiste al recargar. A 390 px, el panel se cierra al navegar o presionar Escape. Se verificaron las secciones de Cobranzas sin desbordamiento y en QA se abrió el detalle móvil de Reparto.
- [x] Confirmar que el Droplet tiene SIPRD y Nginx activos. El sondeo acumuló 49 muestras correctas al cierre de este corte. La migración al contenedor sigue condicionada al cierre de las pruebas de liberación.
