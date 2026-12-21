# Conectores de Almacenamiento (`local`, `s3`, `azure`, `sharepoint`)

Todos los archivos multimedia pasan por la interfaz `StorageConnector`, seleccionada al inicio mediante `STORAGE_DRIVER`.

## Drivers Disponibles

| Driver | Variable `STORAGE_DRIVER` | Uso Típico |
| :--- | :--- | :--- |
| **Disco Local** | `local` | Servidores single-node y Docker con volumen en `/app/uploads` |
| **S3-Compatible** | `s3` | AWS S3, MinIO (`--profile s3`), Cloudflare R2, DigitalOcean Spaces |
| **Azure Blob** | `azure` | Entornos corporativos Microsoft Azure |
| **SharePoint (M365)** | `sharepoint` | Biblioteca de documentos de Microsoft SharePoint vía Graph API (`Sites.Selected` o `Sites.ReadWrite.All`) |

## Control de Acceso y RLS

Con `STORAGE_PUBLIC_MEDIA=false`, `GET /api/v1/media/:bucket/*` requiere sesión autenticada (o token HMAC de corta duración) y verifica permisos RLS/RBAC por capacitación (`training_permissions`), devolviendo siempre `X-Content-Type-Options: nosniff`.

