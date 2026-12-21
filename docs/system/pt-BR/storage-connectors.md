# Conectores de Storage (`local`, `s3`, `azure`, `sharepoint`)

Toda mídia enviada (imagens e vídeos de etapas ou capas) passa pela interface `StorageConnector`, selecionada em tempo de inicialização via `STORAGE_DRIVER`.

## Drivers Disponíveis

| Driver | Variável `STORAGE_DRIVER` | Casos de Uso |
| :--- | :--- | :--- |
| **Disco Local** | `local` | Servidores single-node e Docker com volume montado em `/app/uploads` |
| **S3-Compatible** | `s3` | AWS S3, MinIO (`--profile s3`), Cloudflare R2, DigitalOcean Spaces |
| **Azure Blob** | `azure` | Ambientes corporativos Microsoft Azure |
| **SharePoint (M365)** | `sharepoint` | Biblioteca de documentos do Microsoft SharePoint via Graph API (`Sites.Selected` ou `Sites.ReadWrite.All`) |

## Controle de Acesso e RLS

- Com `STORAGE_PUBLIC_MEDIA=false` (padrão recomendado), `GET /api/v1/media/:bucket/*` exige sessão autenticada (ou token HMAC de curta duração) **e aplica validação RLS/RBAC**: usuários só baixam mídias de treinamentos públicos publicados ou compartilhados consigo via `training_permissions`.
- Todas as respostas de mídia incluem `X-Content-Type-Options: nosniff`.

