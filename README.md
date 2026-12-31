# Grupo Scout # 572 "Nuestra Señora de Luján"
## Distrito 2
## Zona 14
Página web que en principio oficiará de Libro de Oro online del Grupo Scout # 572 "Nuestra Señora de Luján" y posteriormente se irán incorporando mejoras y cambios.

## Panel de dirigentes

Con el servidor andando (`npm install` y `npm start`), el panel está en `http://localhost:3000/admin`.

- **Probar en la computadora:** usuario `admin`, contraseña `admin`. Los cambios quedan en los archivos del proyecto.
- **Cambiar usuario o contraseña:** editar `ADMIN_USER` y `ADMIN_PASSWORD` en el archivo `.env` (la plantilla es `.env.example`) y reiniciar el servidor. Al cambiarla se cierran las sesiones abiertas.
- **En Vercel:** cargar esas variables en Settings > Environment Variables, junto con `GITHUB_TOKEN` y `GITHUB_REPO`, y volver a desplegar. Con `admin` como contraseña el panel no abre en internet.
