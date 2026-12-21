---
title: Guía Completa del Usuario
description: Documentación completa de Smart Guide LMS para colaboradores, instructores, gerentes y administradores.
---

# Guía Completa del Usuario — Smart Guide LMS

**Smart Guide** es un sistema corporativo de gestión de aprendizaje (LMS) 100% self-hosted para web (escritorio y móvil) y aplicación móvil (Android/iOS) con conexión directa al servidor de la empresa mediante código QR.

---

## 1. Para Colaboradores

### Mi Aprendizaje
La pantalla inicial **Mi aprendizaje** concentra:
- **Indicadores clave:** entrenamientos pendientes, atrasados, completados y certificados emitidos.
- **Plazos y pendientes:** lista prioritaria de cursos obligatorios con fecha límite.
- **Certificados recientes:** acceso directo a tus últimos certificados.
- **Tabla de asignaciones:** filtra por *Todos*, *Obligatorios*, *Atrasados* o *Completados* e inicia o continúa al instante.

### Catálogo y Búsqueda Global (`Ctrl+K`)
- Explora todos los entrenamientos en **Catálogo** filtrando por categoría o título.
- Pulsa **`Ctrl+K`** (o haz clic en **Buscar...**) para buscar tanto en títulos como en el contenido de todos los pasos.

### Rutas de Aprendizaje, Evaluaciones y Certificados
- En **Rutas**, sigue secuencias ordenadas con desbloqueo automático por prerrequisito.
- Responde evaluaciones de opción múltiple, verdadero/falso o preguntas abiertas.
- Al aprobar, el **certificado se emite automáticamente** con código verificable y PDF con código QR en **Certificados** (`/verify/<CODIGO>`).

---

## 2. Para Instructores y Creadores

- En **Mis cursos**, crea nuevos entrenamientos (inician como Borrador) y edita **Detalles**, **Pasos** y **Evaluación**.
- Usa **Exportar .sg** e **Importar .sg** para mover entrenamientos completos entre servidores Smart Guide.
- Gestiona accesos en **Compartir** y consulta reportes en **Progreso** con exportación CSV.

---

## 3. Para Gerentes y Administradores

- **Resumen y Expediente (`Gestión > Resumen`):** indicadores globales, cumplimiento por departamento y **Expediente** completo de cada colaborador.
- **Departamentos y Asignaciones:** crea equipos y asigna cursos obligatorios con plazos y notificaciones automáticas.
- **Revisiones y Dudas:** califica preguntas abiertas en **Revisiones** y consulta dudas en **Dúvidas**.
- **Usuarios e Importación CSV:** administra roles (**Administrador**, **Gerente**, **Creador**, **Colaborador**) e importa usuarios en lote mediante CSV.
- **Configuración, Webhooks y App Móvil:** personaliza marca, firma de certificados, webhooks HMAC-SHA256 y código QR de conexión móvil.

---

## 4. Despliegue Rápido con Docker (Imágenes Pre-Compiladas)

```bash
cp .env.example .env
# Edita POSTGRES_PASSWORD, BETTER_AUTH_SECRET y URLs públicas
docker compose -f docker-compose.ghcr.yml up -d
```
