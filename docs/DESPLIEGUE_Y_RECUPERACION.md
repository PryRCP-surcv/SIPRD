# Despliegue y recuperación de SIPRD

El sitio público es [siprd.net.pe](https://siprd.net.pe/). El despliegue existente usa Nginx y systemd en DigitalOcean, con PostgreSQL en Neon. La compilación de React y FastAPI se entregan juntos en la imagen de QA. Compose publica el puerto en la interfaz local para que Nginx pueda actuar como proxy cuando se programe la migración.

## Arranque con Docker

Configurar `DATABASE_URL` con una base PostgreSQL que tenga el esquema de SIPRD y `JWT_SECRET` con la clave del entorno. El perfil de Compose suministrado mantiene deshabilitada la pasarela real. `SIPRD_HTTP_PORT` permite cambiar el puerto local de 8080. Compose conserva los adjuntos en el volumen `adjuntos`.

```sh
docker compose up -d --build
docker compose ps
curl --fail http://127.0.0.1:8080/listo
```

La base debe existir antes de arrancar. `/listo` comprueba acceso al esquema de PostgreSQL. La raíz sirve el frontend compilado. El contenido del volumen se debe respaldar por separado de la imagen.

## Recuperación

Si falla el Droplet, levantar la imagen en otro Droplet, configurar Nginx y HTTPS, conectar a Neon y restaurar los adjuntos. Si también falla la base, restaurar el último respaldo verificado en una base de reemplazo y actualizar la conexión. Comprobar autenticación, una ruta, un cobro y la descarga de una evidencia antes de redirigir el dominio.

El objetivo de 4 h de recuperación cubre aprovisionamiento, restauración, verificaciones y cambio de DNS. El objetivo de pérdida máxima de 24 h requiere un respaldo diario verificado de PostgreSQL y adjuntos, cifrado y conservado fuera del Droplet junto con la configuración recuperable. La clave de cifrado debe poder recuperarse por separado. La programación y el destino externo siguen pendientes de verificación.

En QA local, el respaldo cifrado de una copia de prueba tomó 0.681 s y la recuperación en otra base tomó 2.750 s. Coincidieron los conteos de 1 648 pedidos, 27 rutas, 282 paradas, 12 cobros y dos registros de evidencia. También coincidió el SHA-256 del adjunto disponible en el directorio de QA. Queda comprobar la recuperación de todos los archivos referenciados y medir el tiempo integral en un servidor alternativo.
