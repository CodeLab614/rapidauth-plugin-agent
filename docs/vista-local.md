# Ver un plugin en vivo en RapidAuth

La revisión de un bloque funcional incluye una copia local de RapidAuth con
la revisión del plugin instalada. Desde esa copia puedes iniciar sesión,
probar el cambio y abrir el código en tu editor.

## Preparar la copia de revisión

1. Usa dos carpetas de prueba, una para el código fuente del plugin y otra
   para RapidAuth. Elige una versión de RapidAuth dentro de
   `coreRange` en `plugin.json`. Si la revisión tiene cambios sin commit,
   copia los archivos del cambio a la carpeta de prueba del plugin y
   guarda allí un commit local con esos archivos revisados.
2. En el clon de prueba del plugin, crea una etiqueta local sobre el commit
   que quieres mostrar. Usa la versión del manifiesto. Este ejemplo usa
   `v0.1.0`. Guarda el commit que imprime el segundo comando para comprobar
   la instalación.

   ```bash
   git tag v0.1.0
   git rev-parse 'v0.1.0^{commit}'
   ```

3. En la copia de RapidAuth, agrega el ID del plugin al catálogo
   `scripts/plugins/official-sources.json` con la URL `file://` absoluta
   de su clon de prueba. Conserva las entradas de los demás plugins.
   Instala el plugin desde esa copia de RapidAuth. Cambia `starter` y
   `0.1.0` por el ID y la versión del manifiesto.

   ```bash
   bun install
   bun run plugin:install starter@0.1.0 --dry-run
   bun run plugin:install starter@0.1.0
   bun install
   ```

4. Confirma que el ID, el origen y el commit en
   `.setup/plugins.lock.json` coincidan con la revisión. El código
   instalado queda en `plugins/<id>/` dentro de RapidAuth. Si vas a mostrar
   otra revisión que sigue usando el mismo número de versión, vuelve a
   preparar la instalación en una copia limpia. Para probar una
   actualización entre versiones, usa `plugin:update` sobre la copia que
   tiene instalada la versión anterior.

## Abrir el flujo real

Configura la copia de RapidAuth con una base PostgreSQL de prueba. Si el
flujo envía correo, usa un buzón local como Mailpit. Si hay varias demos,
asigna a cada una una base, un puerto de app y los puertos de los servicios
que levante. Antes de migrar, comprueba la `DATABASE_URL` efectiva. Las
variables exportadas en la terminal tienen prioridad sobre el archivo
`.env`. [Configuración local de RapidAuth](https://github.com/CodeLab614/rapidauth/blob/main/docs/es/00-manual-setup.md#inicio-rápido-para-desarrollo)

Con la base de prueba en ejecución, aplica el esquema de RapidAuth y del
plugin desde la copia instalada. Arranca la app en primer plano. Si usas un
puerto propio, la URL que abras y `BETTER_AUTH_URL` deben coincidir.

```bash
bun run db:deploy
bun dev
```

Prepara una cuenta y datos ficticios con los permisos que necesita el
flujo. Inicia sesión con esa cuenta y prueba la acción por la entrada
normal de RapidAuth. Por ejemplo, en Organizaciones elige **Estudio Norte**
desde **Cambiar de espacio** y abre **Miembros** para comprobar los
controles de propietario. Si el plugin aporta una API o un proceso interno,
usa la acción de RapidAuth que lo activa y comprueba su resultado.

## Entregar la revisión al desarrollador

Al terminar cada bloque funcional que ya se pueda revisar, deja disponible
la copia preparada y comparte estos datos:

- Revisión del plugin y versión de RapidAuth que estás mostrando.
- Un comando de arranque en primer plano y la URL local exacta.
- Cuenta y rol de prueba, dónde obtener la contraseña y la primera acción
  que muestra el cambio.
- Ruta del código instalado para abrirlo en el editor.
- Cómo apagar la app y los servicios de prueba. Si los inicia el mismo
  comando, configura ese comando para cerrarlos juntos al interrumpirlo.

Comprueba la entrega desde una sesión de prueba y apaga los procesos que
usaste para verificarla. Así el desarrollador puede iniciar la copia
desde su propia terminal cuando vaya a revisarla. Si arrancaste servicios
por separado, identifica cómo cerrar solo los de esa demo.
