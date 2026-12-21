import type { Ionicons } from '@expo/vector-icons';

export type HelpRole = 'learner' | 'creator' | 'admin';
export type HelpLocale = 'pt-BR' | 'en' | 'es';

export interface HelpStep {
  title: string;
  detail: string;
}

export interface HelpTable {
  headers: string[];
  rows: string[][];
}

export interface HelpFaqItem {
  q: string;
  a: string;
}

export interface HelpArticleContent {
  title: string;
  summary: string;
  whenToUse: string;
  steps: HelpStep[];
  table?: HelpTable;
  tip?: string;
  warning?: string;
  faq?: HelpFaqItem[];
}

export interface HelpArticle {
  id: string;
  role: HelpRole;
  icon: keyof typeof Ionicons.glyphMap;
  readMinutes: number;
  actionRoute?: string;
  content: Record<HelpLocale, HelpArticleContent>;
}

export const HELP_ARTICLES: HelpArticle[] = [
  // ==================== COLABORADOR / LEARNER ====================
  {
    id: 'getting-started',
    role: 'learner',
    icon: 'log-in-outline',
    readMinutes: 2,
    actionRoute: '/',
    content: {
      'pt-BR': {
        title: 'Primeiros passos, idioma, tema e notificações',
        summary: 'Como acessar o Smart Guide, personalizar sua experiência e usar a busca rápida.',
        whenToUse: 'Ideal para seu primeiro acesso ou para configurar idioma, modo escuro e alertas do navegador.',
        steps: [
          {
            title: 'Entre na sua conta corporativa',
            detail: 'Acesse o endereço do Smart Guide da sua empresa e informe seu e-mail e senha. Se a empresa habilitar acesso corporativo, você também pode entrar com um clique usando Google ou Microsoft.',
          },
          {
            title: 'Escolha o idioma e o tema visual',
            detail: 'Na barra superior, clique em PT, EN ou ES para trocar o idioma imediatamente. Ao lado, clique no ícone de sol/lua para alternar entre o tema claro e o tema escuro.',
          },
          {
            title: 'Ative e acompanhe suas notificações',
            detail: 'Clique no ícone de sino no topo para ver novos treinamentos atribuídos, prazos próximos, respostas às suas dúvidas e correções de provas. Dentro desse painel você pode ativar notificações push no navegador.',
          },
          {
            title: 'Use a busca global (Ctrl+K)',
            detail: 'Clique na barra "Buscar..." no topo (ou pressione Ctrl+K no computador) para encontrar qualquer treinamento ou etapa pelo título ou conteúdo.',
          },
        ],
        tip: 'Esqueceu sua senha? Na tela de login, clique em "Esqueci minha senha" e informe seu e-mail para receber o link de redefinição.',
        faq: [
          {
            q: 'Por que não consigo entrar com Google ou Microsoft?',
            a: 'O administrador pode habilitar ou desabilitar o acesso corporativo individualmente por usuário. Caso apareça aviso de acesso restrito, entre com e-mail e senha ou solicite liberação ao administrador.',
          },
        ],
      },
      en: {
        title: 'Getting started, language, theme, and notifications',
        summary: 'How to sign in, customize your workspace, and use global search.',
        whenToUse: 'Great for your first sign-in or adjusting language, dark mode, and browser alerts.',
        steps: [
          {
            title: 'Sign in to your account',
            detail: 'Open your company Smart Guide URL and sign in with email and password, or use Google/Microsoft sign-in when enabled.',
          },
          {
            title: 'Choose language and theme',
            detail: 'Use PT / EN / ES in the top bar to switch languages instantly, and click the sun/moon icon to toggle light or dark mode.',
          },
          {
            title: 'Check and enable notifications',
            detail: 'Click the bell icon to view new assignments, upcoming deadlines, answered questions, and graded quizzes. You can also turn on browser push alerts inside this panel.',
          },
          {
            title: 'Use global search (Ctrl+K)',
            detail: 'Click the top search box (or press Ctrl+K on desktop) to jump directly to any training or step.',
          },
        ],
        tip: 'Forgot your password? Click "Forgot password" on the login page to receive a reset link.',
      },
      es: {
        title: 'Primeros pasos, idioma, tema y notificaciones',
        summary: 'Cómo ingresar, personalizar tu entorno y usar la búsqueda rápida.',
        whenToUse: 'Ideal para tu primer acceso o para ajustar idioma, tema oscuro y alertas.',
        steps: [
          {
            title: 'Inicia sesión en tu cuenta',
            detail: 'Abre la dirección de Smart Guide de tu empresa e ingresa con correo y contraseña, o con Google/Microsoft si está habilitado.',
          },
          {
            title: 'Elige idioma y tema visual',
            detail: 'Usa PT / EN / ES en la barra superior para cambiar de idioma y el ícono de sol/luna para alternar entre tema claro y oscuro.',
          },
          {
            title: 'Revisa y activa notificaciones',
            detail: 'Haz clic en la campana superior para ver capacitaciones asignadas, plazos, respuestas a tus dudas y evaluaciones corregidas.',
          },
          {
            title: 'Usa la búsqueda global (Ctrl+K)',
            detail: 'Haz clic en "Buscar..." en la barra superior para localizar rápidamente cualquier capacitación o etapa.',
          },
        ],
        tip: '¿Olvidaste tu contraseña? Haz clic en "Olvidé mi contraseña" en la pantalla de acceso.',
      },
    },
  },
  {
    id: 'my-learning-catalog-paths',
    role: 'learner',
    icon: 'school-outline',
    readMinutes: 3,
    actionRoute: '/',
    content: {
      'pt-BR': {
        title: 'Meu Aprendizado, Catálogo e Trilhas de Formação',
        summary: 'Como acompanhar prazos obrigatórios, retomar cursos exatamente de onde parou e seguir trilhas.',
        whenToUse: 'Use diariamente para organizar seus treinamentos obrigatórios e descobrir novos conteúdos.',
        steps: [
          {
            title: 'Acompanhe seus indicadores em Meu Aprendizado',
            detail: 'No topo da tela inicial você vê quantos treinamentos estão pendentes, atrasados, concluídos e quantos certificados já emitiu.',
          },
          {
            title: 'Priorize pelos cartões de Prazos e Minhas Dúvidas',
            detail: 'Logo abaixo dos indicadores, os cartões "Prazos e alertas", "Certificados recentes" e "Minhas dúvidas" mostram o que precisa de atenção imediata.',
          },
          {
            title: 'Filtre e retome seus cursos',
            detail: 'Na tabela de treinamentos, filtre por Todos, Obrigatórios, Atrasados ou Concluídos. Clique em "Iniciar" ou "Continuar" para abrir direto na próxima etapa pendente.',
          },
          {
            title: 'Explore o Catálogo e siga Trilhas',
            detail: 'Em "Catálogo", busque treinamentos opcionais por categoria ou nível. Em "Trilhas", acompanhe sequências completas de capacitação — quando a trilha exige ordem, concluir um treinamento libera automaticamente o próximo.',
          },
        ],
      },
      en: {
        title: 'My Learning, Catalog, and Learning Paths',
        summary: 'Track mandatory deadlines, resume right where you left off, and follow structured tracks.',
        whenToUse: 'Use daily to stay on top of required trainings and explore optional courses.',
        steps: [
          {
            title: 'Review your KPI cards in My Learning',
            detail: 'See pending, overdue, completed trainings, and issued certificates at a glance.',
          },
          {
            title: 'Focus on Deadlines and My Questions',
            detail: 'Use the "Deadlines & alerts", "Recent certificates", and "My questions" cards to jump straight to urgent items.',
          },
          {
            title: 'Filter and resume trainings',
            detail: 'Filter by All, Mandatory, Overdue, or Completed and click Start or Continue to resume from your next incomplete step.',
          },
          {
            title: 'Browse Catalog and Learning Paths',
            detail: 'Explore available courses by category/level in Catalog, or follow ordered multi-course tracks in Learning Paths.',
          },
        ],
      },
      es: {
        title: 'Mi Aprendizaje, Catálogo y Rutas de Formación',
        summary: 'Sigue tus plazos obligatorios, retoma cursos donde los dejaste y avanza en rutas.',
        whenToUse: 'Úsalo a diario para controlar capacitaciones obligatorias y explorar nuevos cursos.',
        steps: [
          {
            title: 'Revisa tus indicadores en Mi Aprendizaje',
            detail: 'Consulta pendientes, vencidos, completados y certificados emitidos en la parte superior.',
          },
          {
            title: 'Prioriza con Plazos y Mis Dudas',
            detail: 'Las tarjetas de alertas, certificados recientes y tus dudas te llevan directo a lo más importante.',
          },
          {
            title: 'Filtra y retoma tus cursos',
            detail: 'Filtra por Todos, Obligatorios, Vencidos o Completados y haz clic en Iniciar o Continuar.',
          },
          {
            title: 'Explora Catálogo y Rutas',
            detail: 'Descubre cursos en Catálogo o sigue secuencias ordenadas de formación en Rutas.',
          },
        ],
      },
    },
  },
  {
    id: 'studying-offline-pdf',
    role: 'learner',
    icon: 'play-circle-outline',
    readMinutes: 3,
    actionRoute: '/catalog',
    content: {
      'pt-BR': {
        title: 'Estudar etapas, baixar para offline e exportar apostila PDF',
        summary: 'Aproveite todos os recursos do leitor de treinamentos, incluindo zoom de mídias, anexos e uso sem internet.',
        whenToUse: 'Sempre que estiver realizando um treinamento ou precisar consultar o procedimento sem conexão.',
        steps: [
          {
            title: 'Entre no Modo Estudo',
            detail: 'Na visão geral do treinamento, clique em "Iniciar estudo" (ou clique diretamente em qualquer etapa da lista) para abrir o leitor passo a passo.',
          },
          {
            title: 'Interaja com imagens, vídeos e documentos',
            detail: 'Clique em qualquer imagem ou vídeo para abrir em tela cheia com zoom. Na seção de documentos anexos, clique para baixar planilhas, PDFs e manuais complementares.',
          },
          {
            title: 'Marque a etapa como concluída',
            detail: 'Ao finalizar a leitura da etapa, clique em "Marcar etapa como concluída". Isso atualiza sua barra de progresso e libera avaliações vinculadas à etapa (quando houver).',
          },
          {
            title: 'Baixe para uso offline ou gere o PDF',
            detail: 'Na visão geral do treinamento, clique em "Baixar para uso offline" para salvar textos e mídias no aparelho. Para imprimir ou arquivar o guia completo, clique em "Exportar PDF" no topo da tela.',
          },
        ],
        tip: 'Quando um treinamento baixado offline recebe atualizações do instrutor, o Smart Guide detecta e sincroniza automaticamente assim que você ficar online.',
      },
      en: {
        title: 'Studying steps, offline mode, and PDF export',
        summary: 'Use the step reader, media lightbox, document downloads, offline mode, and printable PDF.',
        whenToUse: 'Whenever you are taking a course or need to consult procedures without internet.',
        steps: [
          {
            title: 'Enter Study Mode',
            detail: 'Open any training and click "Start study" (or pick a step from the list) to enter the guided reader.',
          },
          {
            title: 'Zoom media and download files',
            detail: 'Click images or videos to expand them in full screen, and download attached PDFs, spreadsheets, or manuals below the step.',
          },
          {
            title: 'Mark each step completed',
            detail: 'Click "Mark step as completed" to record your progress and unlock any checkpoint quiz attached to that step.',
          },
          {
            title: 'Download offline or export PDF',
            detail: 'Click "Download offline" on the overview to save content for offline reading, or click "Export PDF" to generate a printable guide.',
          },
        ],
        tip: 'Offline trainings automatically detect and sync newer versions once you reconnect.',
      },
      es: {
        title: 'Estudiar etapas, modo sin conexión y exportar PDF',
        summary: 'Aprovecha el lector paso a paso, zoom de medios, archivos adjuntos y manual en PDF.',
        whenToUse: 'Cuando realices una capacitación o necesites consultar un procedimiento sin internet.',
        steps: [
          {
            title: 'Ingresa al Modo Estudio',
            detail: 'Abre una capacitación y haz clic en "Iniciar estudio" para avanzar etapa por etapa.',
          },
          {
            title: 'Amplía medios y descarga documentos',
            detail: 'Haz clic en imágenes o videos para verlos en pantalla completa y descarga los archivos adjuntos.',
          },
          {
            title: 'Marca cada etapa como completada',
            detail: 'Haz clic en "Marcar etapa como completada" para registrar tu avance y desbloquear evaluaciones de etapa.',
          },
          {
            title: 'Descarga sin conexión o exporta PDF',
            detail: 'Usa "Descargar sin conexión" en la vista general o "Exportar PDF" en la barra superior.',
          },
        ],
      },
    },
  },
  {
    id: 'questions-vs-comments',
    role: 'learner',
    icon: 'help-circle-outline',
    readMinutes: 2,
    actionRoute: '/',
    content: {
      'pt-BR': {
        title: 'Dúvidas da etapa vs. Comentários da etapa',
        summary: 'Saiba quando abrir uma dúvida formal ao instrutor e quando usar comentários abertos.',
        whenToUse: 'Sempre que tiver uma pergunta sobre um procedimento específico dentro de uma etapa.',
        steps: [
          {
            title: 'Localize as duas abas no final da etapa',
            detail: 'No Modo Estudo, role até o final da etapa para encontrar as abas separadas: "Dúvidas da etapa" e "Comentários da etapa".',
          },
          {
            title: 'Abra uma Dúvida formal ao instrutor',
            detail: 'Na aba "Dúvidas da etapa", clique em "Tirar dúvida", informe o Assunto e a Descrição detalhada. Você pode marcar como Privada (visível apenas para você e instrutores) ou Pública.',
          },
          {
            title: 'Acompanhe em Meu Aprendizado → Minhas Dúvidas',
            detail: 'Todas as suas perguntas aparecem organizadas em Pendentes, Respondidas (com a resposta oficial em destaque) e Para responder (para instrutores e gestores).',
          },
        ],
        table: {
          headers: ['Recurso', 'Para que serve', 'Tem resposta oficial e status?'],
          rows: [
            ['Dúvidas da etapa', 'Pergunta formal sobre aquela etapa enviada ao instrutor/gestor', 'Sim — Pendente / Respondida com notificação'],
            ['Comentários da etapa', 'Observações gerais, dicas práticas e troca entre colegas', 'Não — conversa aberta em formato de comentários'],
          ],
        },
        tip: 'Ao clicar em "Abrir etapa" no cartão de Minhas Dúvidas, o Smart Guide abre exatamente a etapa onde a pergunta foi feita.',
      },
      en: {
        title: 'Step Questions vs. Step Comments',
        summary: 'Know when to submit a formal question to the instructor vs. posting an open comment.',
        whenToUse: 'Whenever you need clarification on a specific step inside a training.',
        steps: [
          {
            title: 'Find both tabs at the bottom of the step',
            detail: 'In Study Mode, scroll below the step content to switch between "Step questions" and "Step comments".',
          },
          {
            title: 'Submit a formal question',
            detail: 'Click "Ask a question", fill in Subject and Detailed description, and choose Public or Private visibility.',
          },
          {
            title: 'Track answers in My Learning → My Questions',
            detail: 'Review your Pending, Answered (with official reply), and To answer queues with one-click links back to the exact step.',
          },
        ],
        table: {
          headers: ['Feature', 'Best used for', 'Official answer & status?'],
          rows: [
            ['Step questions', 'Formal question to the instructor about that step', 'Yes — Pending / Answered with alerts'],
            ['Step comments', 'General remarks, tips, and peer discussion', 'No — open threaded comments'],
          ],
        },
      },
      es: {
        title: 'Dudas de la etapa vs. Comentarios de la etapa',
        summary: 'Diferencia entre enviar una consulta formal al instructor y dejar un comentario.',
        whenToUse: 'Cuando necesites aclarar un procedimiento dentro de una etapa.',
        steps: [
          {
            title: 'Ubica las dos pestañas al final de la etapa',
            detail: 'En Modo Estudio verás "Dudas de la etapa" y "Comentarios de la etapa" por separado.',
          },
          {
            title: 'Registra una duda formal',
            detail: 'Haz clic en "Hacer una pregunta", escribe asunto y detalle, y elige si será pública o privada.',
          },
          {
            title: 'Sigue tus respuestas en Mi Aprendizaje → Mis Dudas',
            detail: 'Consulta Pendientes, Respondidas y Por responder con acceso directo a la etapa exacta.',
          },
        ],
        table: {
          headers: ['Función', 'Uso recomendado', '¿Tiene estado y respuesta oficial?'],
          rows: [
            ['Dudas de la etapa', 'Consulta formal al instructor sobre esa etapa', 'Sí — Pendiente / Respondida con aviso'],
            ['Comentarios de la etapa', 'Observaciones generales e intercambio entre colegas', 'No — conversación abierta'],
          ],
        },
      },
    },
  },
  {
    id: 'assessments-and-certificates',
    role: 'learner',
    icon: 'ribbon-outline',
    readMinutes: 3,
    actionRoute: '/certificates',
    content: {
      'pt-BR': {
        title: 'Avaliações, Termo de Ciência e Certificados',
        summary: 'Como responder provas, assinar o termo de ciência, baixar diplomas em PDF e verificar autenticidade.',
        whenToUse: 'Ao concluir etapas com avaliação, finalizar treinamentos obrigatórios ou precisar comprovar certificação.',
        steps: [
          {
            title: 'Realize avaliações de etapa e avaliação final',
            detail: 'Treinamentos podem ter avaliações intermediárias (liberadas após concluir a etapa) e avaliações finais na tela de conclusão. Questões objetivas são corrigidas na hora; dissertativas são corrigidas pelo instrutor.',
          },
          {
            title: 'Assine o Termo de Ciência (quando exigido)',
            detail: 'Em treinamentos normativos ou de compliance, leia a declaração na tela de conclusão e clique em "Assinar termo de ciência" para registrar sua concordância com a versão atual.',
          },
          {
            title: 'Baixe e valide seus Certificados',
            detail: 'Assim que cumprir todas as etapas, notas mínimas e termo de ciência, seu certificado aparece em "Certificados". Clique em "Baixar PDF" para imprimir/salvar ou em "Verificar" para abrir a página pública com QR Code.',
          },
        ],
        warning: 'Se o treinamento publicar uma nova versão oficial (ex.: v2) com Termo de Ciência obrigatório, será necessário revisar as mudanças e assinar novamente.',
      },
      en: {
        title: 'Assessments, Acknowledgement, and Certificates',
        summary: 'Take quizzes, sign acknowledgements, download PDF diplomas, and verify authenticity.',
        whenToUse: 'When completing checkpoint quizzes, final exams, or downloading your certificates.',
        steps: [
          {
            title: 'Complete step and final assessments',
            detail: 'Objective questions are graded immediately; open-ended responses are reviewed by an instructor.',
          },
          {
            title: 'Sign the Acknowledgement Term (when required)',
            detail: 'Review the compliance statement on the completion stage and click "Sign acknowledgement".',
          },
          {
            title: 'Download and verify certificates',
            detail: 'Once all requirements are met, open "Certificates" to download the PDF diploma or open the public QR verification page.',
          },
        ],
      },
      es: {
        title: 'Evaluaciones, Conformidad y Certificados',
        summary: 'Cómo rendir evaluaciones, firmar conformidad, descargar PDF y validar autenticidad.',
        whenToUse: 'Al completar evaluaciones o descargar tus certificados.',
        steps: [
          {
            title: 'Realiza evaluaciones de etapa y finales',
            detail: 'Las preguntas objetivas se corrigen al instante; las abiertas las evalúa el instructor.',
          },
          {
            title: 'Firma el Término de Conformidad',
            detail: 'Cuando sea obligatorio, lee la declaración en la pantalla de conclusión y haz clic en firmar.',
          },
          {
            title: 'Descarga y valida tus certificados',
            detail: 'En el menú "Certificados", descarga el PDF o abre la página pública de verificación con QR.',
          },
        ],
      },
    },
  },
  {
    id: 'ai-assistant-guide',
    role: 'learner',
    icon: 'sparkles-outline',
    readMinutes: 2,
    actionRoute: '/assistant',
    content: {
      'pt-BR': {
        title: 'Como usar o Assistente IA no dia a dia',
        summary: 'Consulte procedimentos dos seus treinamentos e acompanhe seus prazos usando linguagem natural.',
        whenToUse: 'Quando precisar achar rapidamente uma regra nos treinamentos ou um resumo das suas pendências.',
        steps: [
          {
            title: 'Abra o Assistente IA no menu lateral',
            detail: 'Quando habilitado pela empresa para o seu perfil, o item "Assistente IA" aparece no menu lateral. Clique em "Nova conversa" ou retome uma conversa anterior.',
          },
          {
            title: 'Faça perguntas diretas ou use sugestões rápidas',
            detail: 'Pergunte sobre procedimentos (ex.: "Qual a regra para aprovação na etapa X?") ou sobre seu progresso ("Quais treinamentos obrigatórios estou atrasado?").',
          },
          {
            title: 'Abra a etapa exata pelas Referências clicáveis',
            detail: 'Sempre que a resposta vier de um treinamento, aparecem cartões de "Referências nos treinamentos" logo abaixo — clique para abrir o treinamento exatamente na etapa citada.',
          },
        ],
        tip: 'Por segurança, o Assistente IA consulta apenas os treinamentos e dados que você já tem permissão para ver no Smart Guide.',
      },
      en: {
        title: 'Using the AI Assistant day to day',
        summary: 'Ask natural-language questions about your authorized trainings and personal deadlines.',
        whenToUse: 'When you want to find a procedure quickly or summarize your pending trainings.',
        steps: [
          {
            title: 'Open AI Assistant from the sidebar',
            detail: 'When enabled for your account, click "AI Assistant" in the sidebar to start a new chat or resume a previous conversation.',
          },
          {
            title: 'Ask questions or tap quick suggestions',
            detail: 'Ask about operational procedures or your own deadlines, overdue courses, and certificates.',
          },
          {
            title: 'Jump straight to the source step',
            detail: 'Click any citation card below the answer to open the exact training and step referenced.',
          },
        ],
        tip: 'For security, the AI Assistant only accesses trainings and progress data your account is authorized to view.',
      },
      es: {
        title: 'Cómo usar el Asistente IA en el día a día',
        summary: 'Consulta procedimientos de tus capacitaciones y revisa tus plazos con preguntas directas.',
        whenToUse: 'Cuando necesites encontrar una regla rápidamente o resumir tus pendientes.',
        steps: [
          {
            title: 'Abre Asistente IA en el menú lateral',
            detail: 'Cuando esté habilitado para tu perfil, haz clic en "Asistente IA" para iniciar o retomar una conversación.',
          },
          {
            title: 'Haz preguntas directas o usa sugerencias rápidas',
            detail: 'Consulta procedimientos internos o el resumen de tus plazos y certificados.',
          },
          {
            title: 'Abre la etapa exacta desde las Referencias',
            detail: 'Haz clic en las tarjetas de referencia debajo de la respuesta para ir directo a la etapa citada.',
          },
        ],
      },
    },
  },
  {
    id: 'mobile-app-qr',
    role: 'learner',
    icon: 'qr-code-outline',
    readMinutes: 2,
    content: {
      'pt-BR': {
        title: 'Conectar o aplicativo celular via QR Code',
        summary: 'Use o Smart Guide no celular Android ou iOS conectado diretamente ao servidor da sua empresa.',
        whenToUse: 'Para estudar treinamentos no celular, receber alertas ou acessar conteúdos baixados offline em campo.',
        steps: [
          {
            title: 'Instale e abra o app Smart Guide',
            detail: 'Na tela inicial de conexão do aplicativo, toque em "Escanear QR Code".',
          },
          {
            title: 'Aponte a câmera para o QR Code da empresa',
            detail: 'O QR Code fica disponível para administradores em Gestão → Configurações. Se preferir, digite o endereço do Smart Guide manualmente.',
          },
          {
            title: 'Faça login normalmente',
            detail: 'Entre com sua conta corporativa para sincronizar seus treinamentos, progresso e downloads offline.',
          },
        ],
      },
      en: {
        title: 'Connecting the mobile app via QR Code',
        summary: 'Connect the Android or iOS Smart Guide app directly to your company server.',
        whenToUse: 'When studying on mobile or accessing offline guides in the field.',
        steps: [
          {
            title: 'Install and open Smart Guide mobile',
            detail: 'On the server connection screen, tap "Scan QR Code".',
          },
          {
            title: 'Scan your company QR Code',
            detail: 'Point your camera at the QR Code from Management → Settings, or enter the server address manually.',
          },
          {
            title: 'Sign in with your corporate account',
            detail: 'Your trainings, progress, and offline downloads sync automatically.',
          },
        ],
      },
      es: {
        title: 'Conectar la app móvil con código QR',
        summary: 'Conecta la app Android o iOS directamente al entorno de tu empresa.',
        whenToUse: 'Para estudiar desde el teléfono o consultar guías sin conexión en campo.',
        steps: [
          {
            title: 'Instala y abre Smart Guide en tu teléfono',
            detail: 'En la pantalla de conexión, toca "Escanear código QR".',
          },
          {
            title: 'Escanea el QR de tu empresa',
            detail: 'Apunta al código QR disponible en Gestión → Configuración o ingresa la dirección manualmente.',
          },
          {
            title: 'Inicia sesión normalmente',
            detail: 'Tus capacitaciones, progreso y descargas sin conexión se sincronizarán.',
          },
        ],
      },
    },
  },

  // ==================== INSTRUTOR / CRIADOR ====================
  {
    id: 'create-and-edit-training',
    role: 'creator',
    icon: 'create-outline',
    readMinutes: 4,
    actionRoute: '/my-trainings',
    content: {
      'pt-BR': {
        title: 'Criar treinamentos e dominar o Editor de Etapas',
        summary: 'Estruture treinamentos completos com capa, categorias, texto rico, tabelas, checklists, mídias e anexos.',
        whenToUse: 'Sempre que precisar criar um novo procedimento, treinamento técnico ou curso de integração.',
        steps: [
          {
            title: 'Cadastre os dados principais do treinamento',
            detail: 'Em "Meus cursos", clique em "Novo treinamento". Preencha título, descrição, categorias, nível, tempo estimado, capa e escolha qual modelo de certificado será emitido.',
          },
          {
            title: 'Construa e ordene as etapas',
            detail: 'Na aba "Etapas", adicione cada passo do procedimento. Use as setas para reordenar as etapas sem perder os arquivos anexados.',
          },
          {
            title: 'Use todos os recursos do Editor Rico',
            detail: 'Formate com títulos, negrito/itálico, cores, listas numeradas, checklists, tabelas, blocos de destaque (dica/aviso), vídeos incorporados e links internos para outras etapas.',
          },
          {
            title: 'Anexe mídias e documentos complementares',
            detail: 'Envie imagens, vídeos e arquivos (PDF, Word, Excel, PowerPoint). Para exibir uma imagem no meio do texto, clique em "Mídia" na barra do editor.',
          },
        ],
        tip: 'Use o modo de pré-visualização dentro do editor para conferir exatamente como o colaborador verá a etapa antes de salvar.',
      },
      en: {
        title: 'Creating trainings and mastering the Step Editor',
        summary: 'Build complete trainings with covers, categories, rich formatting, tables, checklists, media, and documents.',
        whenToUse: 'Whenever authoring a new SOP, technical guide, or onboarding course.',
        steps: [
          {
            title: 'Set up training details',
            detail: 'In "My courses", click "New training" and configure title, description, categories, level, duration, cover, and certificate template.',
          },
          {
            title: 'Add and order steps',
            detail: 'In the "Steps" tab, create each lesson and reorder steps with the arrow buttons.',
          },
          {
            title: 'Use the rich text toolbar',
            detail: 'Add headings, formatting, checklists, tables, callout boxes, embedded videos, and links to other steps.',
          },
          {
            title: 'Attach media and documents',
            detail: 'Upload images, videos, and files (PDF, Word, Excel, PowerPoint), and insert images inline directly inside the text.',
          },
        ],
      },
      es: {
        title: 'Crear capacitaciones y dominar el Editor de Etapas',
        summary: 'Construye cursos completos con portada, categorías, texto enriquecido, tablas, medios y documentos.',
        whenToUse: 'Al crear un nuevo procedimiento o curso interno.',
        steps: [
          {
            title: 'Configura los datos generales',
            detail: 'En "Mis cursos", haz clic en "Nueva capacitación" y completa título, descripción, categorías, nivel, duración y certificado.',
          },
          {
            title: 'Crea y ordena las etapas',
            detail: 'En la pestaña "Etapas", agrega cada paso y ordénalo con las flechas.',
          },
          {
            title: 'Aprovecha el Editor Enriquecido',
            detail: 'Usa títulos, listas, tablas, cuadros de aviso, videos incrustados y enlaces a otras etapas.',
          },
          {
            title: 'Adjunta medios y documentos',
            detail: 'Sube imágenes, videos y archivos (PDF, Word, Excel, PowerPoint) e insértalos en el texto.',
          },
        ],
      },
    },
  },
  {
    id: 'versioning-and-publishing',
    role: 'creator',
    icon: 'git-branch-outline',
    readMinutes: 3,
    actionRoute: '/my-trainings',
    content: {
      'pt-BR': {
        title: 'Fluxo de Rascunho, Publicação de Versões e Restauração',
        summary: 'Controle revisões de procedimentos com histórico auditável e restauração segura.',
        whenToUse: 'Para revisar e publicar treinamentos oficiais sem perder versões anteriores.',
        steps: [
          {
            title: 'Edite com segurança em Rascunho',
            detail: 'Todo treinamento novo nasce como Rascunho, visível apenas para criadores, editores e administradores.',
          },
          {
            title: 'Crie um snapshot de versão',
            detail: 'Na aba "Versões" do editor, clique em "Criar versão rascunho" e descreva brevemente o que mudou nesta revisão.',
          },
          {
            title: 'Publique a nova versão oficial',
            detail: 'Clique em "Publicar versão". O Smart Guide atualiza o número oficial (v1, v2, v3...) e libera o treinamento publicado para os colaboradores.',
          },
          {
            title: 'Restaure versões anteriores quando precisar',
            detail: 'No histórico de versões, clique em "Restaurar" para recuperar etapas e avaliações de uma versão anterior como rascunho editável.',
          },
        ],
        table: {
          headers: ['Status', 'Quem pode ver', 'Quando usar'],
          rows: [
            ['Rascunho', 'Apenas criador, editores e admins', 'Enquanto o conteúdo está em elaboração ou revisão'],
            ['Publicado', 'Colaboradores autorizados / Catálogo', 'Versão oficial ativa para estudo e certificação'],
            ['Arquivado', 'Apenas gestão / histórico', 'Procedimentos descontinuados que não devem mais ser estudados'],
          ],
        },
      },
      en: {
        title: 'Drafts, Version Publishing, and Restore',
        summary: 'Manage procedure revisions with full version history and safe rollback.',
        whenToUse: 'When revising and publishing official trainings without losing previous versions.',
        steps: [
          {
            title: 'Edit safely in Draft',
            detail: 'New trainings start as Drafts, visible only to editors and administrators.',
          },
          {
            title: 'Create a version snapshot',
            detail: 'Open the "Versions" tab, click "Create draft version", and summarize what changed.',
          },
          {
            title: 'Publish the official version',
            detail: 'Click "Publish version" to increment the official version (v1, v2, v3...) and make it live.',
          },
          {
            title: 'Restore earlier versions anytime',
            detail: 'Click "Restore" on any historical version to bring its steps and quizzes back as an editable draft.',
          },
        ],
        table: {
          headers: ['Status', 'Who can view', 'When to use'],
          rows: [
            ['Draft', 'Creator, editors, and admins only', 'While authoring or reviewing content'],
            ['Published', 'Authorized learners / Catalog', 'Active official version for study and certification'],
            ['Archived', 'Management / history only', 'Retired procedures no longer open for new learners'],
          ],
        },
      },
      es: {
        title: 'Borradores, Publicación de Versiones y Restauración',
        summary: 'Controla revisiones de procedimientos con historial auditable y restauración segura.',
        whenToUse: 'Al revisar y publicar capacitaciones oficiales conservando el historial.',
        steps: [
          {
            title: 'Edita en Borrador',
            detail: 'Toda capacitación nueva comienza como Borrador, visible solo para editores y administradores.',
          },
          {
            title: 'Crea una versión borrador',
            detail: 'En la pestaña "Versiones", registra un resumen de los cambios.',
          },
          {
            title: 'Publica la versión oficial',
            detail: 'Haz clic en "Publicar versión" para incrementar el número (v1, v2...) y publicarla.',
          },
          {
            title: 'Restaura versiones anteriores',
            detail: 'Usa "Restaurar" en el historial para recuperar etapas y evaluaciones como borrador editable.',
          },
        ],
      },
    },
  },
  {
    id: 'quizzes-and-grading',
    role: 'creator',
    icon: 'checkmark-done-outline',
    readMinutes: 3,
    actionRoute: '/admin?tab=quiz-reviews',
    content: {
      'pt-BR': {
        title: 'Avaliações múltiplas e histórico de correções',
        summary: 'Crie provas por etapa ou finais e corrija questões dissertativas com registro completo de auditoria.',
        whenToUse: 'Para validar o aprendizado com provas objetivas ou dissertativas.',
        steps: [
          {
            title: 'Crie quantas avaliações precisar',
            detail: 'Na aba "Avaliações" do editor, clique em "Nova avaliação". Escolha se ela será aplicada após uma etapa específica (checkpoint) ou na conclusão do treinamento.',
          },
          {
            title: 'Configure critérios de aprovação',
            detail: 'Defina nota mínima (%), limite de tentativas, embaralhamento de perguntas e se a avaliação é obrigatória para emissão do certificado.',
          },
          {
            title: 'Corrija provas dissertativas em Gestão → Correções',
            detail: 'Filtre por Pendentes, Corrigidas ou Todas, atribua a pontuação dentro do limite da questão e escreva um feedback. O sistema registra automaticamente quem corrigiu e quando.',
          },
        ],
      },
      en: {
        title: 'Multiple assessments and grading history',
        summary: 'Create step checkpoints or final exams and grade open-ended answers with full audit trails.',
        whenToUse: 'When validating learning with objective or open-ended assessments.',
        steps: [
          {
            title: 'Create multiple assessments per training',
            detail: 'In the editor’s "Assessments" tab, add checkpoint quizzes after specific steps or final exams.',
          },
          {
            title: 'Configure passing criteria',
            detail: 'Set passing score, max attempts, randomization, and whether the quiz is required for certification.',
          },
          {
            title: 'Grade open-ended responses in Management → Grading',
            detail: 'Filter by Pending, Graded, or All, assign points and feedback, and save. Reviewer name and timestamp are audited automatically.',
          },
        ],
      },
      es: {
        title: 'Evaluaciones múltiples e historial de correcciones',
        summary: 'Crea pruebas por etapa o finales y corrige respuestas abiertas con auditoría completa.',
        whenToUse: 'Para validar el aprendizaje con evaluaciones objetivas o abiertas.',
        steps: [
          {
            title: 'Crea varias evaluaciones por curso',
            detail: 'En la pestaña "Evaluaciones", agrega controles tras una etapa o evaluaciones finales.',
          },
          {
            title: 'Configura criterios de aprobación',
            detail: 'Define nota mínima, intentos máximos y si es obligatoria para el certificado.',
          },
          {
            title: 'Corrige en Gestión → Correcciones',
            detail: 'Asigna puntaje y comentarios; el sistema guarda quién corrigió y cuándo.',
          },
        ],
      },
    },
  },
  {
    id: 'sharing-progress-export',
    role: 'creator',
    icon: 'share-social-outline',
    readMinutes: 3,
    actionRoute: '/my-trainings',
    content: {
      'pt-BR': {
        title: 'Compartilhamento, Progresso e Pacotes .sg',
        summary: 'Defina permissões por usuário ou departamento, acompanhe conclusões em CSV e exporte/importe cursos completos.',
        whenToUse: 'Para liberar treinamentos privados, auditar conclusão ou migrar cursos entre ambientes.',
        steps: [
          {
            title: 'Compartilhe com pessoas ou departamentos',
            detail: 'Clique no ícone de compartilhar do treinamento para conceder acesso a usuários específicos ou departamentos inteiros.',
          },
          {
            title: 'Acompanhe o progresso e exporte CSV',
            detail: 'Clique em "Ver progresso" para ver percentual concluído por colaborador, filtrar por status e baixar a planilha CSV.',
          },
          {
            title: 'Exporte e importe pacotes completos (.sg)',
            detail: 'Clique em "Exportar .sg" para baixar um arquivo único contendo capa, etapas, imagens, vídeos, documentos e avaliações. Em "Meus cursos", clique em "Importar .sg" para subir esse arquivo em outro ambiente.',
          },
        ],
        table: {
          headers: ['Permissão', 'O que permite fazer'],
          rows: [
            ['Visualizador', 'Estudar o treinamento publicado, fazer avaliações e emitir certificado'],
            ['Editor', 'Editar dados, etapas, anexos, avaliações e responder dúvidas'],
            ['Proprietário', 'Tudo do Editor + compartilhar acessos, ver progresso e excluir'],
          ],
        },
      },
      en: {
        title: 'Sharing, Progress Reports, and .sg Packages',
        summary: 'Grant user/department access, export CSV progress reports, and transfer complete courses as .sg files.',
        whenToUse: 'To share private trainings, audit completion, or back up/migrate full courses.',
        steps: [
          {
            title: 'Share with users or departments',
            detail: 'Open the Share screen on any training to grant Viewer, Editor, or Owner access.',
          },
          {
            title: 'Monitor progress and export CSV',
            detail: 'Open "View progress" to track completion per learner and download CSV reports.',
          },
          {
            title: 'Export and import .sg packages',
            detail: 'Use "Export .sg" to bundle cover, steps, media, documents, and quizzes into one file, and "Import .sg" in My Courses to upload it.',
          },
        ],
        table: {
          headers: ['Permission', 'Allowed actions'],
          rows: [
            ['Viewer', 'Study published training, take quizzes, and earn certificates'],
            ['Editor', 'Edit details, steps, media, quizzes, and answer questions'],
            ['Owner', 'Everything in Editor + manage sharing, view progress, and delete'],
          ],
        },
      },
      es: {
        title: 'Compartir, Progreso y Paquetes .sg',
        summary: 'Controla accesos, exporta reportes CSV y respalda/migra cursos completos en archivos .sg.',
        whenToUse: 'Para compartir cursos privados, auditar avances o migrar capacitaciones.',
        steps: [
          {
            title: 'Comparte con usuarios o departamentos',
            detail: 'Concede acceso de Visualizador, Editor o Propietario desde la pantalla Compartir.',
          },
          {
            title: 'Consulta progreso y exporta CSV',
            detail: 'Abre "Ver progreso" para seguir avances y descargar reportes.',
          },
          {
            title: 'Exporta e importa paquetes .sg',
            detail: 'Descarga un curso completo con sus archivos usando "Exportar .sg" y súbelo con "Importar .sg".',
          },
        ],
      },
    },
  },
  {
    id: 'certificate-studio',
    role: 'creator',
    icon: 'color-palette-outline',
    readMinutes: 2,
    actionRoute: '/admin?tab=certificate-templates',
    content: {
      'pt-BR': {
        title: 'Estúdio de Modelos de Certificado',
        summary: 'Crie modelos visuais personalizados com a identidade da empresa e vincule a cada treinamento.',
        whenToUse: 'Quando quiser diferenciar diplomas por área, norma regulatória ou identidade visual.',
        steps: [
          {
            title: 'Crie um novo modelo',
            detail: 'Em "Gestão → Modelos de certificado", clique em "Novo modelo" e escolha o layout (Executivo, Clássico, Moderno ou Minimalista) e o estilo de borda.',
          },
          {
            title: 'Personalize cores, textos e assinantes',
            detail: 'Defina cores da marca, título, texto principal, logotipo e até dois assinantes acompanhando a pré-visualização em tempo real.',
          },
          {
            title: 'Defina como padrão ou vincule ao curso',
            detail: 'Marque um modelo como padrão da empresa ou selecione um modelo específico nas configurações de cada treinamento.',
          },
        ],
      },
      en: {
        title: 'Certificate Template Studio',
        summary: 'Design custom diploma templates and assign them as default or per training.',
        whenToUse: 'When customizing certificates by department, compliance program, or brand.',
        steps: [
          {
            title: 'Create a template',
            detail: 'In "Management → Certificate templates", click "New template" and choose layout and border style.',
          },
          {
            title: 'Customize colors, text, and signers',
            detail: 'Adjust brand colors, title, body text, logo, and up to two signers with live preview.',
          },
          {
            title: 'Assign as default or per training',
            detail: 'Mark a template as company default or select it individually in each training.',
          },
        ],
      },
      es: {
        title: 'Estudio de Modelos de Certificado',
        summary: 'Diseña diplomas personalizados y vincúlalos como predeterminados o por capacitación.',
        whenToUse: 'Para adaptar certificados según área o identidad visual.',
        steps: [
          {
            title: 'Crea un nuevo modelo',
            detail: 'En "Gestión → Modelos de certificado", elige diseño y borde.',
          },
          {
            title: 'Personaliza colores, textos y firmantes',
            detail: 'Edita colores, logotipo y hasta dos firmantes con vista previa en vivo.',
          },
          {
            title: 'Asígnalo por defecto o por curso',
            detail: 'Define el modelo predeterminado o selecciónalo en cada capacitación.',
          },
        ],
      },
    },
  },

  // ==================== ADMINISTRADOR / GESTOR ====================
  {
    id: 'analytics-and-dossier',
    role: 'admin',
    icon: 'stats-chart-outline',
    readMinutes: 3,
    actionRoute: '/admin?tab=analytics',
    content: {
      'pt-BR': {
        title: 'Painel de Visão Geral e Dossiê do Colaborador',
        summary: 'Monitore conformidade por departamento, prazos vencidos, aprovação em provas e histórico individual.',
        whenToUse: 'Para reuniões de gestão, auditorias internas e acompanhamento de metas de treinamento.',
        steps: [
          {
            title: 'Filtre por período e departamento',
            detail: 'Em "Gestão → Visão geral", escolha o intervalo (7, 30, 90 ou 365 dias) e, se desejar, filtre por um departamento específico.',
          },
          {
            title: 'Identifique gargalos e pendências',
            detail: 'Analise o gráfico de atividade diária, conformidade por departamento, lista de prazos vencidos e ranking dos treinamentos.',
          },
          {
            title: 'Consulte o Dossiê individual',
            detail: 'Selecione qualquer colaborador no seletor "Dossiê do colaborador" para ver todas as atribuições, notas, certificados e termos de ciência assinados por ele.',
          },
        ],
      },
      en: {
        title: 'Analytics Overview and Employee Dossier',
        summary: 'Monitor department compliance, overdue deadlines, pass rates, and individual learning history.',
        whenToUse: 'For management reviews, compliance audits, and tracking training goals.',
        steps: [
          {
            title: 'Filter by period and department',
            detail: 'In "Management → Overview", select a time range (7, 30, 90, or 365 days) and optionally filter by department.',
          },
          {
            title: 'Spot bottlenecks and overdue items',
            detail: 'Review daily activity charts, department compliance, overdue assignments, and top trainings.',
          },
          {
            title: 'Open the Employee Dossier',
            detail: 'Pick any employee to inspect their complete record of assignments, quiz scores, certificates, and signed acknowledgements.',
          },
        ],
      },
      es: {
        title: 'Visión General y Expediente del Colaborador',
        summary: 'Supervisa cumplimiento por departamento, plazos vencidos e historial individual.',
        whenToUse: 'Para auditorías internas y seguimiento de metas de capacitación.',
        steps: [
          {
            title: 'Filtra por período y departamento',
            detail: 'En "Gestión → Visión general", selecciona el rango de días y el departamento.',
          },
          {
            title: 'Detecta atrasos y cuellos de botella',
            detail: 'Revisa gráficos diarios, cumplimiento por área y asignaciones vencidas.',
          },
          {
            title: 'Consulta el Expediente individual',
            detail: 'Selecciona un colaborador para ver sus asignaciones, notas, certificados y conformidades.',
          },
        ],
      },
    },
  },
  {
    id: 'users-departments-assignments',
    role: 'admin',
    icon: 'people-outline',
    readMinutes: 4,
    actionRoute: '/admin?tab=users',
    content: {
      'pt-BR': {
        title: 'Usuários, Departamentos, Atribuições e Perfis',
        summary: 'Gerencie contas, importação em lote via CSV, departamentos e treinamentos obrigatórios com prazo.',
        whenToUse: 'Ao admitir novos colaboradores, organizar setores ou disparar treinamentos obrigatórios.',
        steps: [
          {
            title: 'Cadastre ou importe usuários em lote',
            detail: 'Em "Gestão → Usuários", crie contas individualmente ou importe uma planilha CSV. Você pode ativar/desativar contas e definir se o usuário pode acessar via Google/Microsoft.',
          },
          {
            title: 'Organize Departamentos e Gestores',
            detail: 'Em "Gestão → Departamentos", crie setores, vincule um gestor responsável e adicione colaboradores usando a busca.',
          },
          {
            title: 'Dispare Atribuições obrigatórias com prazo',
            detail: 'Em "Gestão → Atribuições", selecione o treinamento, escolha um usuário ou departamento inteiro, marque se é obrigatório e informe a data limite.',
          },
        ],
        table: {
          headers: ['Perfil', 'Principais permissões'],
          rows: [
            ['Colaborador', 'Estuda treinamentos, tira dúvidas, faz provas e baixa certificados'],
            ['Criador', 'Tudo do Colaborador + cria/edita treinamentos, versões e modelos de certificado'],
            ['Gestor', 'Acompanha Visão Geral, Atribuições, Departamentos, Correções e Dúvidas'],
            ['Administrador', 'Controle total da plataforma, usuários, IA, integrações e configurações'],
          ],
        },
      },
      en: {
        title: 'Users, Departments, Assignments, and Roles',
        summary: 'Manage accounts, bulk CSV imports, departments, and mandatory assignments with due dates.',
        whenToUse: 'When onboarding employees, structuring teams, or assigning required trainings.',
        steps: [
          {
            title: 'Create or bulk-import users',
            detail: 'In "Management → Users", add accounts individually or import via CSV, toggle active status, and control OAuth access per user.',
          },
          {
            title: 'Organize Departments and Managers',
            detail: 'In "Management → Departments", create teams, assign a manager, and add members.',
          },
          {
            title: 'Assign mandatory trainings with deadlines',
            detail: 'In "Management → Assignments", assign a course to a person or entire department with due date.',
          },
        ],
        table: {
          headers: ['Role', 'Key permissions'],
          rows: [
            ['Learner', 'Study trainings, ask questions, take quizzes, download certificates'],
            ['Creator', 'Learner + author trainings, publish versions, design certificate templates'],
            ['Manager', 'Analytics Overview, Assignments, Departments, Grading, and Q&A Inbox'],
            ['Administrator', 'Full platform control including users, AI governance, integrations, and settings'],
          ],
        },
      },
      es: {
        title: 'Usuarios, Departamentos, Asignaciones y Perfiles',
        summary: 'Administra cuentas, importación CSV, departamentos y capacitaciones obligatorias.',
        whenToUse: 'Al incorporar personal o asignar cursos obligatorios con fecha límite.',
        steps: [
          {
            title: 'Crea o importa usuarios en lote',
            detail: 'En "Gestión → Usuarios", registra cuentas o importa CSV y controla el acceso corporativo.',
          },
          {
            title: 'Organiza Departamentos y Gestores',
            detail: 'Crea áreas, define un gestor responsable y vincula integrantes.',
          },
          {
            title: 'Asigna capacitaciones obligatorias',
            detail: 'En "Gestión → Asignaciones", asigna cursos a personas o departamentos con fecha límite.',
          },
        ],
      },
    },
  },
  {
    id: 'ai-governance-admin',
    role: 'admin',
    icon: 'sparkles-outline',
    readMinutes: 3,
    actionRoute: '/admin?tab=ai',
    content: {
      'pt-BR': {
        title: 'Governança de Inteligência Artificial (Admin)',
        summary: 'Configure provedores de IA, controle quem pode usar o Assistente IA, defina limites e audite o uso.',
        whenToUse: 'Para ativar o Assistente IA com segurança e controle de custos na empresa.',
        steps: [
          {
            title: 'Cadastre e teste uma conexão de IA',
            detail: 'Em "Gestão → Inteligência Artificial → Conexões e Modelos", clique em "Nova conexão", escolha o provedor (Anthropic, OpenAI, Google Gemini ou OpenAI-Compatible), informe o modelo e a chave de acesso, clique em "Testar conexão" e salve.',
          },
          {
            title: 'Defina quem pode acessar e quais análises são permitidas',
            detail: 'Na aba "Acessos e Políticas", escolha os perfis e departamentos liberados, crie exceções individuais (permitir ou bloquear um usuário), defina o limite diário de mensagens e ative a chave "IA Habilitada" no topo.',
          },
          {
            title: 'Acompanhe a Auditoria e reindexe a Base de Conhecimento',
            detail: 'Na aba "Auditoria e Base", clique em "Reindexar base" sempre que quiser atualizar o índice de etapas e acompanhe o histórico de consultas e consumo de tokens por usuário.',
          },
        ],
        tip: 'Todas as chaves de acesso cadastradas são criptografadas no banco de dados e nunca voltam a ser exibidas em texto puro.',
      },
      en: {
        title: 'AI Governance (Administrator)',
        summary: 'Configure AI providers, control user/department access, set quotas, and monitor audit logs.',
        whenToUse: 'To safely enable and govern the AI Assistant across your organization.',
        steps: [
          {
            title: 'Add and test an AI connection',
            detail: 'In "Management → Artificial Intelligence → Connections & Models", add Anthropic, OpenAI, Gemini, or an OpenAI-Compatible gateway, click "Test connection", and activate it.',
          },
          {
            title: 'Configure access policies and quotas',
            detail: 'In "Access & Policies", set allowed roles, departments, individual user overrides, daily/monthly limits, and toggle "AI Enabled" on.',
          },
          {
            title: 'Monitor Audit Logs and Knowledge Base',
            detail: 'In "Audit & Knowledge", reindex training steps and filter usage logs by user, status, and date range.',
          },
        ],
      },
      es: {
        title: 'Gobernanza de Inteligencia Artificial (Admin)',
        summary: 'Configura proveedores de IA, controla accesos, define cuotas y revisa la auditoría.',
        whenToUse: 'Para habilitar el Asistente IA de forma segura y controlada.',
        steps: [
          {
            title: 'Registra y prueba una conexión de IA',
            detail: 'En "Gestión → Inteligencia Artificial", configura Anthropic, OpenAI, Gemini o un proveedor compatible y haz clic en "Probar conexión".',
          },
          {
            title: 'Define accesos y límites',
            detail: 'Configura perfiles, departamentos, excepciones individuales y límite diario de mensajes.',
          },
          {
            title: 'Supervisa Auditoría y Base de Conocimiento',
            detail: 'Reindexa etapas y revisa el historial de consultas y consumo de tokens.',
          },
        ],
      },
    },
  },
  {
    id: 'troubleshooting-faq',
    role: 'learner',
    icon: 'construct-outline',
    readMinutes: 3,
    content: {
      'pt-BR': {
        title: 'Perguntas Frequentes e Solução de Problemas',
        summary: 'Respostas rápidas para as situações mais comuns no uso diário do Smart Guide.',
        whenToUse: 'Consulte antes de abrir chamado de suporte quando algo não sair como esperado.',
        steps: [
          {
            title: 'Verifique se todas as etapas e provas foram concluídas',
            detail: 'Para emitir o certificado, 100% das etapas obrigatórias, todas as avaliações obrigatórias (com nota mínima atingida) e o Termo de Ciência (se ativo) precisam estar completos.',
          },
          {
            title: 'Recarregue a tela se notar conteúdo antigo',
            detail: 'Se o instrutor acabou de publicar uma nova versão ou atualizar um treinamento, atualize a página (ou puxe para baixo no celular) para carregar os dados mais recentes.',
          },
        ],
        faq: [
          {
            q: 'Concluí todas as etapas, mas meu certificado ainda não apareceu. Por quê?',
            a: 'Verifique se há uma avaliação pendente de correção pelo instrutor (questão dissertativa) ou um Termo de Ciência aguardando sua assinatura na tela de conclusão do treinamento.',
          },
          {
            q: 'Não estou vendo um treinamento que meu colega vê.',
            a: 'O treinamento pode estar em Rascunho ou configurado como Privado apenas para determinados departamentos/usuários. Peça ao instrutor ou gestor para compartilhar ou atribuir o treinamento a você.',
          },
          {
            q: 'O PDF do certificado não abriu ao clicar em Baixar PDF.',
            a: 'Verifique se o navegador não bloqueou pop-ups. O Smart Guide possui impressão integrada automática — aguarde um segundo para a janela de impressão/PDF abrir.',
          },
          {
            q: 'O Assistente IA não aparece no meu menu lateral.',
            a: 'O Assistente IA só é exibido quando o administrador ativa o recurso e libera o acesso para o seu perfil ou departamento.',
          },
        ],
      },
      en: {
        title: 'Frequently Asked Questions & Troubleshooting',
        summary: 'Quick answers to the most common everyday questions in Smart Guide.',
        whenToUse: 'Check here first whenever something does not behave as expected.',
        steps: [
          {
            title: 'Confirm all steps, quizzes, and acknowledgement are complete',
            detail: 'Certificates are issued automatically once 100% of steps, required quizzes (passing score), and acknowledgement terms are fulfilled.',
          },
          {
            title: 'Refresh if you see older content',
            detail: 'If an instructor just published a new version, reload the page or pull to refresh on mobile.',
          },
        ],
        faq: [
          {
            q: 'I finished all steps, why is my certificate not issued yet?',
            a: 'Check if there is an open-ended quiz awaiting instructor grading or an Acknowledgement Term awaiting your signature on the completion stage.',
          },
          {
            q: 'I cannot see a training my colleague has access to.',
            a: 'The training may still be in Draft or restricted to specific departments/users. Ask the instructor or manager to grant access.',
          },
          {
            q: 'Why is AI Assistant not visible in my sidebar?',
            a: 'The AI Assistant appears only when enabled by an administrator and allowed for your role or department.',
          },
        ],
      },
      es: {
        title: 'Preguntas Frecuentes y Solución de Problemas',
        summary: 'Respuestas rápidas a las dudas más comunes en Smart Guide.',
        whenToUse: 'Consulta esta guía ante cualquier inconveniente cotidiano.',
        steps: [
          {
            title: 'Verifica etapas, evaluaciones y conformidad',
            detail: 'El certificado se emite automáticamente al completar el 100% de etapas, evaluaciones obligatorias aprobadas y conformidad.',
          },
          {
            title: 'Actualiza la pantalla si ves contenido anterior',
            detail: 'Si se publicó una nueva versión recientemente, recarga la página para ver los cambios.',
          },
        ],
        faq: [
          {
            q: 'Terminé todas las etapas pero no veo mi certificado.',
            a: 'Revisa si hay una evaluación abierta pendiente de corrección o un Término de Conformidad por firmar.',
          },
          {
            q: 'No veo el Asistente IA en el menú.',
            a: 'El Asistente IA solo se muestra cuando el administrador lo activa y autoriza tu perfil o departamento.',
          },
        ],
      },
    },
  },
];
