---
title: Guia Completo do Usuário
description: Documentação completa de uso do Smart Guide LMS para colaboradores, instrutores, gestores e administradores.
---

# Guia Completo do Usuário — Smart Guide LMS

O **Smart Guide** é um sistema corporativo de gestão de aprendizagem (LMS) 100% self-hosted, projetado para web (desktop e celular) e aplicativo móvel (Android/iOS) com conexão direta ao servidor da empresa via QR Code.

---

## 1. Para Colaboradores (Aprendizado)

### Meu Aprendizado
A tela inicial **Meu aprendizado** reúne:
- **Indicadores rápidos:** treinamentos pendentes, atrasados, concluídos e certificados emitidos.
- **Prazos e pendências:** lista prioritária dos cursos obrigatórios com data limite.
- **Certificados recentes:** acesso direto aos últimos certificados concluídos.
- **Tabela completa de atribuições:** filtre por *Todos*, *Obrigatórios*, *Atrasados* ou *Concluídos* e clique em **Iniciar** ou **Continuar**.

### Catálogo e Busca Global (`Ctrl+K`)
- Em **Catálogo**, navegue por todos os treinamentos públicos e filtre por categoria ou título.
- Pressione **`Ctrl+K`** (ou clique em **Buscar...** no topo) para pesquisar simultaneamente em **títulos de treinamentos** e **dentro do texto de todas as etapas**.

### Trilhas de Aprendizagem
- Em **Trilhas**, siga sequências estruturadas de treinamentos.
- Quando a trilha exige ordem sequencial, cada curso é desbloqueado automaticamente após a conclusão do anterior.

### Avaliações e Certificados
- Ao concluir as etapas de um treinamento que possui avaliação, responda às questões (múltipla escolha, verdadeiro/falso ou dissertativa).
- Ao atingir a nota mínima (e após correção, no caso de questões dissertativas), o **certificado é emitido automaticamente**.
- Em **Certificados**, clique em **PDF** para baixar/imprimir o certificado com QR Code ou em **Validar** para abrir a página pública `/verify/<CODIGO>`.

### Notificações e Recuperação de Senha
- Clique no ícone de **sino** no topo para ver novas atribuições e certificados emitidos.
- Caso esqueça sua senha, utilize **Esqueci minha senha** na tela de login.

---

## 2. Para Instrutores e Criadores de Conteúdo

### Criar e Editar Treinamentos
- Acesse **Meus cursos** e clique em **Novo treinamento**.
- O treinamento nasce como **Rascunho** para edição segura antes da publicação.
- Na tela de edição, use as três abas:
  1. **Detalhes:** título, descrição rica, capa, categorias, visibilidade e comentários.
  2. **Etapas:** crie, ordene e anexe imagens, vídeos e documentos (PDF/DOCX/XLSX) em cada etapa.
  3. **Avaliação:** configure nota mínima, limite de tentativas, embaralhamento e adicione questões de múltipla escolha, verdadeiro/falso e dissertativas.

### Exportar e Importar Pacotes `.sg`
- Para reutilizar ou compartilhar um treinamento entre servidores Smart Guide:
  - Na tela de edição, clique em **Exportar .sg** para baixar o pacote portátil contendo metadados, etapas e avaliação.
  - Em **Meus cursos**, clique em **Importar .sg** e cole o conteúdo do arquivo `.sg` para criar automaticamente um novo rascunho pronto para revisão.

### Compartilhamento e Progresso
- Use **Compartilhar** para conceder acesso individual ou por departamento (Visualizador, Editor ou Proprietário).
- Use **Progresso** para acompanhar o avanço de cada colaborador etapa por etapa e exportar o relatório em CSV.

---

## 3. Para Gestores e Administradores

### Visão Geral e Dossiê do Colaborador
- Em **Gestão > Visão geral**, acompanhe usuários ativos, treinamentos publicados, certificados emitidos, provas pendentes e a **taxa de conformidade por departamento**.
- Clique em **Dossiê** em qualquer colaborador para consultar todo o histórico de certificados, notas de avaliações e termos de ciência.

### Departamentos e Atribuições
- Em **Gestão > Departamentos**, crie setores/equipes e gerencie os membros.
- Em **Gestão > Atribuições**, atribua treinamentos obrigatórios ou opcionais a um **Departamento inteiro** ou a um **Colaborador específico**, com prazo opcional. Os colaboradores recebem notificação automática.

### Correção de Provas e Dúvidas
- Em **Gestão > Correções**, avalie respostas dissertativas pendentes atribuindo pontuação e feedback; ao aprovar, o certificado é emitido automaticamente.
- Em **Gestão > Dúvidas**, acompanhe todas as perguntas feitas pelos colaboradores nas etapas.

### Usuários e Importação via CSV
- Em **Gestão > Usuários**, gerencie os papéis **Administrador**, **Gestor**, **Criador** e **Colaborador**.
- Clique em **Importar CSV** para cadastrar dezenas ou centenas de colaboradores de uma vez (`name,email,role,groups,password`), criando e vinculando departamentos automaticamente.

### Configurações, Certificados, Webhooks e Mobile
- Em **Gestão > Configurações**, personalize nome, logotipo, idioma padrão, auto-cadastro, **dados de assinatura/rodapé dos certificados** e gere o **QR Code de conexão direta** para o aplicativo mobile.
- Em **Gestão > Webhooks**, cadastre endpoints HTTPS assinados com HMAC-SHA256 para eventos (`assignment.created`, `training.completed`, `certificate.issued`, `quiz.passed`).

---

## 4. Implantação Rápida via Docker (Imagens Pré-Buildadas)

1. Copie `.env.example` para `.env` e defina `POSTGRES_PASSWORD`, `BETTER_AUTH_SECRET` e as URLs públicas.
2. Suba o sistema com imagens já compiladas do GitHub Container Registry:

```bash
docker compose -f docker-compose.ghcr.yml up -d
```

O banco executa as migrações automaticamente na inicialização e a saúde do serviço pode ser verificada em `GET /health`.
