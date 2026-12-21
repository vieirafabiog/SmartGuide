import type { Ionicons } from '@expo/vector-icons';

export type HelpRole = 'learner' | 'creator' | 'admin';
export type HelpLocale = 'pt-BR' | 'en' | 'es';

export interface HelpArticleContent {
  title: string;
  summary: string;
  steps: string[];
  tip?: string;
}

export interface HelpArticle {
  id: string;
  role: HelpRole;
  icon: keyof typeof Ionicons.glyphMap;
  content: Record<HelpLocale, HelpArticleContent>;
}

export const HELP_ARTICLES: HelpArticle[] = [
  // ==================== COLABORADOR / LEARNER ====================
  {
    id: 'getting-started',
    role: 'learner',
    icon: 'log-in-outline',
    content: {
      'pt-BR': {
        title: 'Primeiros passos, idioma, tema e notificações',
        summary: 'Como acessar o Smart Guide, ajustar o idioma, alternar entre modo claro e escuro e ativar alertas.',
        steps: [
          'Acesse o endereço do Smart Guide da sua empresa e entre com seu e-mail e senha — ou clique em Entrar com Google/Microsoft se a empresa habilitar acesso corporativo.',
          'Na barra superior, use os botões PT / EN / ES para escolher o idioma de sua preferência.',
          'Clique no ícone de sol ou lua na barra superior para alternar entre o tema claro e o tema escuro.',
          'Clique no ícone de sino para ver seus avisos de novos treinamentos, prazos, respostas às suas dúvidas e avaliações corrigidas. Se desejar, ative as notificações do navegador dentro desse painel.',
          'Use a barra de busca no topo (ou o atalho Ctrl+K no computador) para localizar rapidamente qualquer treinamento ou etapa.',
        ],
        tip: 'Se esquecer sua senha, clique em "Esqueci minha senha" na tela de login para receber um link de redefinição por e-mail.',
      },
      en: {
        title: 'Getting started, language, theme, and notifications',
        summary: 'How to sign in, switch languages, toggle light/dark mode, and enable alerts.',
        steps: [
          'Open your company Smart Guide address and sign in with your email and password — or use Google/Microsoft sign-in if enabled.',
          'Use the PT / EN / ES selector in the top bar to choose your preferred language.',
          'Click the sun or moon icon in the top bar to switch between light and dark themes.',
          'Click the bell icon to view alerts for new assignments, deadlines, answered questions, and graded assessments. You can also enable browser notifications from this panel.',
          'Use the top search bar (or press Ctrl+K on desktop) to quickly find any training or step.',
        ],
        tip: 'If you forget your password, click "Forgot password" on the login screen to receive a reset link by email.',
      },
      es: {
        title: 'Primeros pasos, idioma, tema y notificaciones',
        summary: 'Cómo ingresar, cambiar el idioma, alternar entre modo claro y oscuro y activar alertas.',
        steps: [
          'Abre la dirección de Smart Guide de tu empresa e inicia sesión con tu correo y contraseña, o usa el acceso corporativo con Google/Microsoft.',
          'En la barra superior, usa los botones PT / EN / ES para elegir tu idioma preferido.',
          'Haz clic en el ícono de sol o luna en la barra superior para cambiar entre tema claro y oscuro.',
          'Haz clic en el ícono de campana para ver avisos de capacitaciones, plazos, respuestas a tus dudas y evaluaciones corregidas.',
          'Usa la barra de búsqueda superior (o Ctrl+K en computadora) para encontrar rápidamente cualquier capacitación o etapa.',
        ],
        tip: 'Si olvidaste tu contraseña, haz clic en "Olvidé mi contraseña" en la pantalla de acceso.',
      },
    },
  },
  {
    id: 'my-learning-catalog-paths',
    role: 'learner',
    icon: 'school-outline',
    content: {
      'pt-BR': {
        title: 'Meu Aprendizado, Catálogo e Trilhas',
        summary: 'Acompanhe seus treinamentos obrigatórios, prazos, trilhas de formação e explore cursos disponíveis.',
        steps: [
          'Em "Meu aprendizado", confira no topo seus indicadores de pendências, prazos atrasados, concluídos e certificados.',
          'Use os cartões de "Prazos e alertas" e "Certificados recentes" para ir direto ao que precisa de atenção.',
          'Na tabela de treinamentos, filtre por Todos, Obrigatórios, Atrasados ou Concluídos e clique em Iniciar ou Continuar para retomar exatamente de onde parou.',
          'Em "Catálogo", explore todos os treinamentos liberados para você, filtrando por categoria, nível ou palavra-chave.',
          'Em "Trilhas", acompanhe sequências completas de treinamentos organizadas por tema ou cargo. Quando a trilha exige ordem, conclua um curso para liberar o próximo.',
        ],
      },
      en: {
        title: 'My Learning, Catalog, and Learning Paths',
        summary: 'Track mandatory trainings, deadlines, structured paths, and browse available courses.',
        steps: [
          'In "My learning", review your summary cards for pending, overdue, completed trainings, and certificates.',
          'Use the "Deadlines & alerts" and "Recent certificates" cards to jump straight to priority items.',
          'Filter the training table by All, Mandatory, Overdue, or Completed, and click Start or Continue to resume right where you left off.',
          'In "Catalog", browse all trainings available to you by category, level, or search keyword.',
          'In "Learning paths", follow structured multi-course tracks. When order is enforced, completing one course unlocks the next.',
        ],
      },
      es: {
        title: 'Mi Aprendizaje, Catálogo y Rutas',
        summary: 'Sigue tus capacitaciones obligatorias, plazos, rutas formativas y explora cursos disponibles.',
        steps: [
          'En "Mi aprendizaje", revisa tus indicadores de pendientes, vencidos, completados y certificados.',
          'Usa las tarjetas de "Plazos y alertas" y "Certificados recientes" para ir directo a lo prioritario.',
          'Filtra la tabla por Todos, Obligatorios, Vencidos o Completados y haz clic en Iniciar o Continuar para retomar donde lo dejaste.',
          'En "Catálogo", explora todas las capacitaciones disponibles por categoría, nivel o búsqueda.',
          'En "Rutas", sigue recorridos completos de cursos; cuando el orden es obligatorio, al completar un curso se desbloquea el siguiente.',
        ],
      },
    },
  },
  {
    id: 'studying-offline-pdf',
    role: 'learner',
    icon: 'play-circle-outline',
    content: {
      'pt-BR': {
        title: 'Como estudar etapas, baixar para offline e gerar PDF',
        summary: 'Navegue pelas etapas, assista vídeos, baixe documentos anexos, estude sem internet e imprima o manual.',
        steps: [
          'Abra um treinamento e clique em "Iniciar estudo" (ou "Continuar estudo") para abrir o leitor passo a passo.',
          'Leia o conteúdo, amplie imagens/vídeos clicando sobre eles e baixe documentos anexos (PDF, planilhas, manuais) na seção de arquivos da etapa.',
          'Ao terminar a leitura de uma etapa, clique em "Marcar etapa como concluída" e avance com o botão "Próxima etapa".',
          'Para estudar sem internet, clique em "Baixar para uso offline" na visão geral do treinamento. Quando houver atualização, o sistema sincroniza automaticamente ao reconectar.',
          'Para imprimir ou arquivar o treinamento completo em formato de apostila, clique em "Exportar PDF" na barra superior do treinamento.',
        ],
      },
      en: {
        title: 'Studying steps, offline mode, and PDF manual',
        summary: 'Navigate steps, watch videos, download attachments, study offline, and export a printable PDF.',
        steps: [
          'Open a training and click "Start study" (or "Continue study") to enter the step-by-step reader.',
          'Read the content, click images or videos to zoom in, and download attached files (PDFs, spreadsheets, guides) below the step.',
          'When you finish a step, click "Mark step as completed" and move on with "Next step".',
          'To study without internet, click "Download offline" on the training overview. Updates sync automatically once you reconnect.',
          'To print or archive the full guide, click "Export PDF" in the training top bar.',
        ],
      },
      es: {
        title: 'Cómo estudiar etapas, modo sin conexión y PDF',
        summary: 'Navega por las etapas, mira videos, descarga anexos, estudia sin internet y genera el manual en PDF.',
        steps: [
          'Abre una capacitación y haz clic en "Iniciar estudio" (o "Continuar") para abrir el lector paso a paso.',
          'Lee el contenido, amplía imágenes o videos haciendo clic sobre ellos y descarga los documentos adjuntos.',
          'Al terminar una etapa, haz clic en "Marcar etapa como completada" y avanza con "Siguiente etapa".',
          'Para estudiar sin conexión, haz clic en "Descargar sin conexión" en la vista general.',
          'Para imprimir o guardar el manual completo, haz clic en "Exportar PDF" en la barra superior.',
        ],
      },
    },
  },
  {
    id: 'questions-vs-comments',
    role: 'learner',
    icon: 'help-circle-outline',
    content: {
      'pt-BR': {
        title: 'Dúvidas da etapa vs. Comentários da etapa',
        summary: 'Entenda a diferença entre abrir uma dúvida formal ao instrutor e deixar um comentário na etapa.',
        steps: [
          'Dentro do Modo Estudo, ao final de cada etapa você encontra duas abas separadas: "Dúvidas da etapa" e "Comentários da etapa".',
          'Use "Dúvidas da etapa" quando precisar de uma resposta oficial do instrutor sobre aquela etapa específica. Clique em "Tirar dúvida", informe o assunto, descreva a pergunta e escolha se ela será pública ou privada.',
          'Acompanhe todas as suas perguntas em "Meu aprendizado → Minhas dúvidas", organizadas nas abas Pendentes, Respondidas e (para instrutores/gestores) Para responder.',
          'Use "Comentários da etapa" para observações gerais, dicas de operação ou conversas abertas com outros participantes.',
        ],
        tip: 'Quando o instrutor responder sua dúvida, você receberá uma notificação com link direto para a etapa exata.',
      },
      en: {
        title: 'Step Questions vs. Step Comments',
        summary: 'Understand the difference between submitting a formal question to the instructor and posting a comment.',
        steps: [
          'Inside Study Mode, at the bottom of each step you will find two separate tabs: "Step questions" and "Step comments".',
          'Use "Step questions" when you need an official answer from the instructor about that specific step. Click "Ask a question", enter a subject and description, and choose public or private visibility.',
          'Track all your questions in "My learning → My questions", organized under Pending, Answered, and (for instructors/managers) To answer.',
          'Use "Step comments" for general remarks, practical tips, or open discussion with peers.',
        ],
        tip: 'When an instructor answers your question, you receive a notification linking straight to that exact step.',
      },
      es: {
        title: 'Dudas de la etapa vs. Comentarios de la etapa',
        summary: 'Conoce la diferencia entre enviar una duda formal al instructor y dejar un comentario.',
        steps: [
          'Dentro del Modo Estudio, al final de cada etapa encontrarás dos pestañas separadas: "Dudas de la etapa" y "Comentarios de la etapa".',
          'Usa "Dúvidas de la etapa" cuando necesites una respuesta oficial del instructor sobre esa etapa. Haz clic en "Hacer una pregunta", escribe el asunto y detalle, y elige si será pública o privada.',
          'Sigue todas tus preguntas en "Mi aprendizaje → Mis dudas", separadas en Pendientes, Respondidas y Por responder.',
          'Usa "Comentarios de la etapa" para observaciones generales o intercambio con otros participantes.',
        ],
        tip: 'Cuando el instructor responda tu duda, recibirás una notificación con enlace directo a la etapa exacta.',
      },
    },
  },
  {
    id: 'assessments-and-certificates',
    role: 'learner',
    icon: 'ribbon-outline',
    content: {
      'pt-BR': {
        title: 'Avaliações, Termo de Ciência e Certificados',
        summary: 'Como realizar provas, assinar o termo de ciência, baixar certificados em PDF e verificar autenticidade.',
        steps: [
          'Alguns treinamentos possuem avaliações intermediárias (ao concluir uma etapa específica) e/ou avaliação final na etapa de conclusão.',
          'Responda às questões de múltipla escolha, verdadeiro/falso ou dissertativas e clique em "Enviar avaliação". Questões objetivas são corrigidas na hora; questões dissertativas aguardam correção do instrutor.',
          'Se o treinamento exigir "Termo de Ciência", leia a declaração na tela de conclusão e clique em "Assinar termo de ciência" para registrar sua concordância com a versão atual.',
          'Cumprindo todas as etapas, notas mínimas e termo de ciência, seu certificado é emitido automaticamente e fica disponível no menu "Certificados".',
          'Em "Certificados", clique em "Baixar PDF" para imprimir/salvar seu diploma ou em "Verificar" para abrir a página pública de autenticidade com QR Code.',
        ],
      },
      en: {
        title: 'Assessments, Acknowledgement, and Certificates',
        summary: 'How to take quizzes, sign the acknowledgement term, download PDF certificates, and verify authenticity.',
        steps: [
          'Trainings may include checkpoint quizzes after specific steps and/or a final assessment on the completion screen.',
          'Answer multiple-choice, true/false, or open-ended questions and click "Submit assessment". Objective questions are graded immediately; open-ended answers are graded by an instructor.',
          'If an acknowledgement term is required, review it on the completion screen and click "Sign acknowledgement".',
          'Once all required steps, passing scores, and acknowledgement are complete, your certificate is issued automatically under "Certificates".',
          'In "Certificates", click "Download PDF" to save/print your diploma or "Verify" to open the public authenticity page with QR Code.',
        ],
      },
      es: {
        title: 'Evaluaciones, Término de Conformidad y Certificados',
        summary: 'Cómo rendir evaluaciones, firmar conformidad, descargar certificados en PDF y verificar su autenticidad.',
        steps: [
          'Las capacitaciones pueden incluir evaluaciones intermedias tras una etapa específica y/o una evaluación final.',
          'Responde las preguntas y haz clic en "Enviar evaluación". Las preguntas objetivas se corrigen al instante; las abiertas las revisa el instructor.',
          'Si el curso requiere término de conformidad, léelo en la pantalla de conclusión y haz clic en "Firmar conformidad".',
          'Al cumplir todos los requisitos, tu certificado se emite automáticamente en el menú "Certificados".',
          'En "Certificados", haz clic en "Descargar PDF" o en "Verificar" para abrir la página pública de validación con código QR.',
        ],
      },
    },
  },
  {
    id: 'mobile-app-qr',
    role: 'learner',
    icon: 'qr-code-outline',
    content: {
      'pt-BR': {
        title: 'Como conectar o aplicativo celular via QR Code',
        summary: 'Use o Smart Guide no celular Android ou iOS conectado diretamente ao ambiente da sua empresa.',
        steps: [
          'Instale o aplicativo Smart Guide no seu celular e abra-o.',
          'Na tela inicial de conexão, toque em "Escanear QR Code" e aponte a câmera para o QR Code fornecido pela sua empresa (disponível em Gestão → Configurações).',
          'Se preferir, digite manualmente o endereço do Smart Guide da empresa e toque em "Conectar".',
          'Após conectar, faça login normalmente com sua conta corporativa. Seus treinamentos, progresso e downloads offline ficarão disponíveis no aparelho.',
        ],
      },
      en: {
        title: 'Connecting the mobile app via QR Code',
        summary: 'Use Smart Guide on Android or iOS connected directly to your company server.',
        steps: [
          'Install and open the Smart Guide app on your phone.',
          'On the connection screen, tap "Scan QR Code" and point your camera at the QR Code provided by your company (found under Management → Settings).',
          'Alternatively, type your company Smart Guide address manually and tap "Connect".',
          'Sign in with your corporate account to access your trainings, progress, and offline downloads on mobile.',
        ],
      },
      es: {
        title: 'Cómo conectar la app móvil mediante código QR',
        summary: 'Usa Smart Guide en tu teléfono Android o iOS conectado al entorno de tu empresa.',
        steps: [
          'Instala y abre la aplicación Smart Guide en tu teléfono.',
          'En la pantalla de conexión, toca "Escanear código QR" y apunta al QR entregado por tu empresa (disponible en Gestión → Configuración).',
          'Si prefieres, escribe manualmente la dirección del servidor de tu empresa y toca "Conectar".',
          'Inicia sesión normalmente para acceder a tus capacitaciones y descargas sin conexión.',
        ],
      },
    },
  },

  // ==================== INSTRUTOR / CRIADOR ====================
  {
    id: 'create-and-edit-training',
    role: 'creator',
    icon: 'create-outline',
    content: {
      'pt-BR': {
        title: 'Criar treinamentos e usar o Editor Completo de Etapas',
        summary: 'Configure capa, categorias, certificado e construa etapas ricas com textos, tabelas, imagens, vídeos e arquivos.',
        steps: [
          'No menu "Meus cursos", clique em "Novo treinamento" e preencha título, descrição, categorias, nível, tempo estimado, capa e modelo de certificado.',
          'Na aba "Etapas", clique em "Nova etapa" para adicionar cada passo do treinamento. Você pode reordenar as etapas pelas setas a qualquer momento.',
          'No editor de texto da etapa, utilize títulos, negrito/itálico, cores, listas, checklists, tabelas, blocos de destaque (aviso/dica), links para outras etapas e vídeos incorporados.',
          'Anexe imagens, vídeos e documentos (PDF, Word, Excel, PowerPoint) na seção de mídias da etapa e insira imagens diretamente no meio do texto clicando em "Mídia".',
          'Use o botão de pré-visualização do editor para conferir exatamente como o colaborador verá a etapa antes de salvar.',
        ],
      },
      en: {
        title: 'Creating trainings and using the Rich Step Editor',
        summary: 'Configure covers, categories, certificates, and build rich steps with tables, media, and documents.',
        steps: [
          'In "My courses", click "New training" and fill in title, description, categories, level, estimated time, cover image, and certificate template.',
          'In the "Steps" tab, click "New step" to add each lesson and reorder steps using the arrow controls.',
          'Use the rich text toolbar for headings, formatting, colors, checklists, tables, callout boxes, links to other steps, and embedded videos.',
          'Upload images, videos, and documents (PDF, Word, Excel, PowerPoint) and insert images inline inside the step text.',
          'Toggle preview mode in the editor to check how learners will see the step before saving.',
        ],
      },
      es: {
        title: 'Crear capacitaciones y usar el Editor Completo de Etapas',
        summary: 'Configura portada, categorías, certificado y crea etapas con tablas, imágenes, videos y archivos.',
        steps: [
          'En "Mis cursos", haz clic en "Nueva capacitación" y completa título, descripción, categorías, nivel, duración, portada y modelo de certificado.',
          'En la pestaña "Etapas", haz clic en "Nueva etapa" para agregar cada paso y ordénalos con las flechas.',
          'Usa la barra del editor para títulos, formato, colores, listas de verificación, tablas, cuadros de aviso, enlaces a otras etapas y videos.',
          'Adjunta imágenes, videos y documentos (PDF, Word, Excel, PowerPoint) e insértalos directamente en el texto.',
          'Usa la vista previa del editor para revisar cómo lo verá el participante antes de guardar.',
        ],
      },
    },
  },
  {
    id: 'versioning-and-publishing',
    role: 'creator',
    icon: 'git-branch-outline',
    content: {
      'pt-BR': {
        title: 'Rascunho, Publicação de Versões e Histórico',
        summary: 'Controle revisões de procedimentos com histórico completo e possibilidade de restaurar versões anteriores.',
        steps: [
          'Todo treinamento novo começa como "Rascunho", visível apenas para quem tem permissão de edição.',
          'Quando o conteúdo estiver revisado, acesse a aba "Versões" dentro do editor do treinamento.',
          'Clique em "Criar versão rascunho" informando um resumo do que mudou (ex.: "Atualização da norma NR-12").',
          'Depois de conferir, clique em "Publicar versão" — isso incrementa o número da versão oficial (v1, v2, v3...), coloca o treinamento no ar e, se o Termo de Ciência estiver ativo, solicita nova assinatura aos colaboradores.',
          'A qualquer momento você pode consultar o histórico de versões e clicar em "Restaurar" para recuperar o conteúdo de uma versão anterior como rascunho editável.',
        ],
      },
      en: {
        title: 'Drafts, Version Publishing, and History',
        summary: 'Control procedure revisions with full version history and one-click restore.',
        steps: [
          'Every new training starts as a "Draft", visible only to editors and administrators.',
          'Once content is ready, open the "Versions" tab inside the training editor.',
          'Click "Create draft version" and describe what changed.',
          'Click "Publish version" to increment the official version (v1, v2, v3...), publish the training, and require updated acknowledgement if enabled.',
          'At any time, review past versions and click "Restore" to bring an earlier version back as an editable draft.',
        ],
      },
      es: {
        title: 'Borradores, Publicación de Versiones e Historial',
        summary: 'Controla revisiones de procedimientos con historial completo y restauración de versiones anteriores.',
        steps: [
          'Toda capacitación nueva comienza como "Borrador", visible solo para editores y administradores.',
          'Cuando el contenido esté listo, abre la pestaña "Versiones" en el editor.',
          'Haz clic en "Crear versión borrador" describiendo los cambios realizados.',
          'Haz clic en "Publicar versión" para actualizar el número oficial (v1, v2, v3...) y poner el curso disponible.',
          'En cualquier momento puedes restaurar una versión anterior como borrador editable.',
        ],
      },
    },
  },
  {
    id: 'quizzes-and-grading',
    role: 'creator',
    icon: 'checkmark-done-outline',
    content: {
      'pt-BR': {
        title: 'Criar múltiplas avaliações e corrigir provas dissertativas',
        summary: 'Adicione avaliações por etapa ou finais, defina nota mínima e tentativas, e acompanhe o histórico de correções.',
        steps: [
          'No editor do treinamento, abra a aba "Avaliações" e clique em "Nova avaliação". Você pode criar quantas avaliações precisar no mesmo treinamento.',
          'Escolha se a avaliação será "Final" (ao concluir todas as etapas) ou vinculada a uma "Etapa específica" (checkpoint).',
          'Defina nota mínima de aprovação, limite de tentativas, embaralhamento de perguntas e adicione questões de múltipla escolha, verdadeiro/falso ou dissertativas.',
          'Para corrigir respostas dissertativas, acesse "Gestão → Correções", filtre por Pendentes, Corrigidas ou Todas, atribua a pontuação, escreva um feedback e salve. O histórico completo (quem corrigiu e quando) fica registrado.',
        ],
      },
      en: {
        title: 'Creating multiple assessments and grading open-ended answers',
        summary: 'Add step checkpoints or final exams, configure passing scores and attempts, and audit grading history.',
        steps: [
          'In the training editor, open the "Assessments" tab and click "New assessment". You can create multiple assessments per training.',
          'Choose whether the assessment is a Final exam or a checkpoint after a specific step.',
          'Set passing score, max attempts, question randomization, and add multiple-choice, true/false, or open-ended questions.',
          'To grade open-ended answers, go to "Management → Grading", filter by Pending/Graded/All, enter points and feedback, and save. Full reviewer history is recorded automatically.',
        ],
      },
      es: {
        title: 'Crear múltiples evaluaciones y corregir preguntas abiertas',
        summary: 'Agrega evaluaciones por etapa o finales, define nota mínima y revisa el historial de correcciones.',
        steps: [
          'En el editor de la capacitación, abre la pestaña "Evaluaciones" y haz clic en "Nueva evaluación".',
          'Define si será una evaluación final o un control tras una etapa específica.',
          'Configura nota mínima, intentos máximos y agrega preguntas de opción múltiple, verdadero/falso o abiertas.',
          'Para corregir respuestas abiertas, ve a "Gestión → Correcciones", asigna el puntaje y comentario y guarda.',
        ],
      },
    },
  },
  {
    id: 'sharing-progress-export',
    role: 'creator',
    icon: 'share-social-outline',
    content: {
      'pt-BR': {
        title: 'Compartilhar, acompanhar progresso e exportar/importar (.sg)',
        summary: 'Controle quem pode ver ou editar cada treinamento, exporte planilhas de progresso e transfira cursos completos em arquivo .sg.',
        steps: [
          'No treinamento ou em "Meus cursos", clique no ícone de compartilhar para conceder acesso a usuários específicos ou departamentos inteiros (Visualizador, Editor ou Proprietário).',
          'Clique no ícone de gráfico ("Ver progresso") para acompanhar quem concluiu, quem está em andamento e exportar o relatório em CSV.',
          'Para fazer backup ou levar um treinamento completo (com capa, etapas, imagens, vídeos, documentos e avaliações) para outro ambiente, clique em "Exportar .sg".',
          'Para importar um pacote recebido, vá em "Meus cursos", clique em "Importar .sg" e selecione o arquivo .sg do seu computador.',
        ],
      },
      en: {
        title: 'Sharing, tracking progress, and .sg export/import',
        summary: 'Manage per-training access, export CSV progress reports, and transfer complete courses as .sg packages.',
        steps: [
          'Click the share icon on a training to grant Viewer, Editor, or Owner access to specific users or entire departments.',
          'Click the chart icon ("View progress") to monitor completion per employee and export a CSV report.',
          'To back up or move a complete training (including cover, steps, media, documents, and quizzes), click "Export .sg".',
          'To import a package, go to "My courses", click "Import .sg", and upload the .sg file.',
        ],
      },
      es: {
        title: 'Compartir, seguir progreso y exportar/importar (.sg)',
        summary: 'Controla accesos por capacitación, exporta reportes CSV y transfiere cursos completos en archivos .sg.',
        steps: [
          'Haz clic en el ícono de compartir para dar acceso de Visualizador, Editor o Propietario a usuarios o departamentos.',
          'Haz clic en "Ver progreso" para consultar el avance por colaborador y exportar en CSV.',
          'Para respaldar o mover una capacitación completa con sus archivos y evaluaciones, haz clic en "Exportar .sg".',
          'Para importar, ve a "Mis cursos", haz clic en "Importar .sg" y selecciona el archivo .sg.',
        ],
      },
    },
  },
  {
    id: 'certificate-studio',
    role: 'creator',
    icon: 'color-palette-outline',
    content: {
      'pt-BR': {
        title: 'Estúdio de Modelos de Certificado',
        summary: 'Personalize vários modelos de diploma com cores, molduras, assinaturas e vincule cada treinamento ao modelo ideal.',
        steps: [
          'Acesse "Gestão → Modelos de certificado" e clique em "Novo modelo".',
          'Escolha o layout (Executivo, Clássico, Moderno ou Minimalista), o estilo de borda e as cores da marca.',
          'Edite o título, subtítulo, texto principal (usando variáveis automáticas como nome do curso e data), rodapé e até dois assinantes.',
          'Acompanhe a pré-visualização em tempo real ao lado e salve o modelo. Você pode marcá-lo como padrão ou selecioná-lo individualmente na edição de cada treinamento.',
        ],
      },
      en: {
        title: 'Certificate Template Studio',
        summary: 'Design multiple diploma templates with brand colors, borders, and signers, and assign them per training.',
        steps: [
          'Go to "Management → Certificate templates" and click "New template".',
          'Choose layout (Executive, Classic, Modern, or Minimal), border style, and brand colors.',
          'Customize title, subtitle, body text, footer, logo, and up to two signers.',
          'Review the live preview and save. Set it as default or pick a specific template in each training’s settings.',
        ],
      },
      es: {
        title: 'Estudio de Modelos de Certificado',
        summary: 'Personaliza múltiples modelos de diploma con colores, bordes y firmantes, y vincúlalos a cada capacitación.',
        steps: [
          'Ve a "Gestión → Modelos de certificado" y haz clic en "Nuevo modelo".',
          'Elige diseño, estilo de borde y colores de tu marca.',
          'Personaliza textos, pie de página, logotipo y hasta dos firmantes.',
          'Revisa la vista previa en vivo y guarda el modelo para usarlo por defecto o en cursos específicos.',
        ],
      },
    },
  },

  // ==================== ADMINISTRADOR / GESTOR ====================
  {
    id: 'analytics-and-dossier',
    role: 'admin',
    icon: 'stats-chart-outline',
    content: {
      'pt-BR': {
        title: 'Painel de Visão Geral e Dossiê do Colaborador',
        summary: 'Acompanhe indicadores de adesão, prazos vencidos, desempenho em avaliações e o histórico individual de cada pessoa.',
        steps: [
          'Em "Gestão → Visão geral", filtre os indicadores por período (7, 30, 90 ou 365 dias) e por departamento.',
          'Analise a evolução diária de conclusões, conformidade por departamento, treinamentos atrasados e ranking de cursos.',
          'Para consultar o histórico completo de uma pessoa (atribuições, notas, certificados emitidos e termos de ciência assinados), selecione o colaborador no seletor de "Dossiê do colaborador".',
        ],
      },
      en: {
        title: 'Analytics Overview and Employee Dossier',
        summary: 'Monitor compliance metrics, overdue trainings, assessment pass rates, and individual learning history.',
        steps: [
          'In "Management → Overview", filter metrics by time range (7, 30, 90, or 365 days) and by department.',
          'Review daily activity charts, department compliance, overdue items, and top trainings.',
          'To inspect an individual’s full history (assignments, quiz scores, certificates, and signed acknowledgements), pick them in the "Employee dossier" selector.',
        ],
      },
      es: {
        title: 'Panel de Visión General y Expediente del Colaborador',
        summary: 'Supervisa indicadores de cumplimiento, plazos vencidos, aprobación de evaluaciones e historial individual.',
        steps: [
          'En "Gestión → Visión general", filtra los indicadores por período y departamento.',
          'Revisa gráficos de actividad diaria, cumplimiento por departamento y capacitaciones vencidas.',
          'Para ver el historial completo de una persona, selecciónala en el buscador de "Expediente del colaborador".',
        ],
      },
    },
  },
  {
    id: 'users-departments-assignments',
    role: 'admin',
    icon: 'people-outline',
    content: {
      'pt-BR': {
        title: 'Usuários, Departamentos, Atribuições e Categorias',
        summary: 'Cadastre equipes individualmente ou via planilha, organize departamentos e defina treinamentos obrigatórios com prazo.',
        steps: [
          'Em "Gestão → Usuários", crie contas, importe vários colaboradores de uma vez via CSV, defina perfis (Colaborador, Criador, Gestor ou Administrador), bloqueie/ative acessos e controle se o usuário pode entrar com login corporativo (Google/Microsoft).',
          'Em "Gestão → Departamentos", crie setores, vincule um gestor responsável e adicione ou remova integrantes usando a busca paginada.',
          'Em "Gestão → Atribuições", atribua um treinamento para uma pessoa ou para um departamento inteiro, definindo se é obrigatório e qual a data limite de conclusão.',
          'Em "Gestão → Categorias", organize os assuntos dos cursos com cores para facilitar a navegação no Catálogo.',
        ],
      },
      en: {
        title: 'Users, Departments, Assignments, and Categories',
        summary: 'Register team members individually or via CSV, organize departments, and assign mandatory trainings with due dates.',
        steps: [
          'In "Management → Users", create accounts, bulk-import via CSV, assign roles (Learner, Creator, Manager, Admin), activate/deactivate users, and toggle corporate OAuth sign-in per user.',
          'In "Management → Departments", create teams, assign a manager, and add or remove members.',
          'In "Management → Assignments", assign a training to an individual or an entire department with mandatory flag and due date.',
          'In "Management → Categories", organize training topics with color labels.',
        ],
      },
      es: {
        title: 'Usuarios, Departamentos, Asignaciones y Categorías',
        summary: 'Registra equipos individualmente o por CSV, organiza departamentos y asigna capacitaciones obligatorias con plazo.',
        steps: [
          'En "Gestión → Usuarios", crea cuentas, importa en lote vía CSV, define perfiles y controla el acceso corporativo (Google/Microsoft).',
          'En "Gestión → Departamentos", crea áreas, define un gestor responsable y gestiona integrantes.',
          'En "Gestión → Asignaciones", asigna capacitaciones a personas o departamentos completos con obligatoriedad y fecha límite.',
          'En "Gestión → Categorías", organiza los temas de los cursos con colores.',
        ],
      },
    },
  },
  {
    id: 'inbox-integrations-settings',
    role: 'admin',
    icon: 'settings-outline',
    content: {
      'pt-BR': {
        title: 'Responder Dúvidas, Integrações e Configurações da Empresa',
        summary: 'Centralize respostas aos alunos, conecte avisos automáticos a outros sistemas e personalize a identidade da empresa.',
        steps: [
          'Em "Gestão → Dúvidas", veja todas as perguntas enviadas nas etapas, filtre por Pendentes ou Respondidas, responda diretamente ou abra a etapa exata para contexto.',
          'Em "Gestão → Webhooks", cadastre endereços de outros sistemas da empresa para receber avisos automáticos quando alguém concluir um treinamento ou emitir um certificado. Use o botão "Testar" para validar a conexão.',
          'Em "Gestão → Chaves de acesso", gere credenciais controladas caso sua equipe de TI precise integrar relatórios com sistemas externos.',
          'Em "Gestão → Configurações", personalize o nome da empresa, logotipo, idioma padrão, assinatura padrão dos certificados e baixe/exiba o QR Code de conexão para o aplicativo celular.',
        ],
      },
      en: {
        title: 'Answering Questions, Integrations, and Company Settings',
        summary: 'Centralize learner Q&A, send automated alerts to external systems, and customize company branding.',
        steps: [
          'In "Management → Questions", filter all step questions by Pending or Answered, reply inline, or open the exact step.',
          'In "Management → Webhooks", register external company systems to receive automatic notifications when trainings are completed or certificates are issued, and click "Test" to verify delivery.',
          'In "Management → API keys", manage controlled credentials if your IT team integrates reports with external tools.',
          'In "Management → Settings", configure company name, logo, default language, default certificate signer, and display the mobile app connection QR Code.',
        ],
      },
      es: {
        title: 'Responder Dudas, Integraciones y Configuración de la Empresa',
        summary: 'Centraliza consultas de participantes, conecta avisos automáticos y personaliza la identidad corporativa.',
        steps: [
          'En "Gestión → Dudas", filtra preguntas por Pendientes o Respondidas, responde directamente o abre la etapa exacta.',
          'En "Gestión → Webhooks", registra sistemas externos para recibir avisos automáticos y usa "Probar" para verificar la conexión.',
          'En "Gestión → Claves de acceso", administra credenciales controladas para integraciones externas.',
          'En "Gestión → Configuración", personaliza nombre, logotipo, idioma predeterminado, firmante y código QR para la app móvil.',
        ],
      },
    },
  },
];
