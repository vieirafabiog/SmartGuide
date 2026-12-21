import type { AiCitation } from './rls-rag.service.js';

interface HelpKnowledgeEntry {
  id: string;
  title: string;
  keywords: string;
  excerpt: string;
}

const HELP_KNOWLEDGE: HelpKnowledgeEntry[] = [
  {
    id: 'getting-started',
    title: 'Primeiros passos, idioma, tema e notificações',
    keywords: 'login entrar senha esqueci idioma pt en es tema escuro claro notificacao sino busca ctrl+k',
    excerpt:
      'Acesse com e-mail e senha ou Google/Microsoft. Na barra superior troque o idioma (PT/EN/ES), alterne entre tema claro e escuro pelo ícone de sol/lua, clique no sino para ver avisos e ativar notificações push, e use Buscar (Ctrl+K) para localizar treinamentos ou etapas.',
  },
  {
    id: 'my-learning-catalog-paths',
    title: 'Meu Aprendizado, Catálogo e Trilhas',
    keywords: 'meu aprendizado catalogo trilhas pendentes atrasados obrigatorios progresso retomar',
    excerpt:
      'Em Meu Aprendizado veja seus indicadores de pendências, atrasos, concluídos e certificados, além dos cartões Prazos e alertas, Certificados recentes e Minhas dúvidas. Use Catálogo para cursos livres e Trilhas para sequências ordenadas de treinamentos.',
  },
  {
    id: 'studying-offline-pdf',
    title: 'Estudar etapas, modo offline e exportar PDF',
    keywords: 'estudar etapa offline baixar pdf imprimir apostila video imagem zoom documento anexo',
    excerpt:
      'Clique em Iniciar estudo para abrir o leitor passo a passo. Clique em imagens/vídeos para ampliar, baixe documentos anexos e marque cada etapa como concluída. Na visão geral é possível baixar o treinamento para uso offline ou exportar em PDF.',
  },
  {
    id: 'questions-vs-comments',
    title: 'Dúvidas da etapa vs. Comentários da etapa',
    keywords: 'duvida duvidas comentario comentarios pergunta instrutor privada publica minhas duvidas',
    excerpt:
      'No Modo Estudo existem duas abas separadas ao final da etapa: Dúvidas da etapa (pergunta formal ao instrutor com status Pendente/Respondida e resposta oficial, acompanhada em Meu Aprendizado → Minhas dúvidas) e Comentários da etapa (conversa aberta entre participantes).',
  },
  {
    id: 'assessments-and-certificates',
    title: 'Avaliações, Termo de Ciência e Certificados',
    keywords: 'avaliacao prova quiz nota tentativa termo ciencia assinatura certificado diploma pdf verificar qr',
    excerpt:
      'Treinamentos podem ter avaliações por etapa (checkpoint) e avaliação final. Questões objetivas são corrigidas na hora e dissertativas pelo instrutor. Cumprindo etapas, notas mínimas e Termo de Ciência, o certificado é emitido em Certificados com download em PDF e verificação pública por QR Code.',
  },
  {
    id: 'ai-assistant-guide',
    title: 'Como usar o Assistente IA',
    keywords: 'assistente ia inteligencia artificial chat conversa referencias citacoes',
    excerpt:
      'O Assistente IA responde perguntas sobre os treinamentos liberados para você e sobre seus prazos/progresso, sempre respeitando suas permissões. Clique nos cartões de Referências abaixo da resposta para abrir a etapa exata.',
  },
  {
    id: 'mobile-app-qr',
    title: 'Conectar o aplicativo celular via QR Code',
    keywords: 'app celular mobile android ios qr code conectar servidor',
    excerpt:
      'Abra o app Smart Guide no celular, toque em Escanear QR Code e aponte para o QR Code disponível em Gestão → Configurações (ou digite o endereço da empresa manualmente).',
  },
  {
    id: 'create-and-edit-training',
    title: 'Criar treinamentos e Editor Completo de Etapas',
    keywords: 'criar editar treinamento etapa editor texto rico tabela imagem video midia anexo',
    excerpt:
      'Em Meus cursos clique em Novo treinamento, preencha dados, capa e modelo de certificado. Na aba Etapas adicione e reordene passos usando o editor rico (títulos, listas, checklists, tabelas, callouts, vídeos e mídias inline).',
  },
  {
    id: 'versioning-and-publishing',
    title: 'Rascunho, Publicação de Versões e Restauração',
    keywords: 'rascunho versao publicar historico restaurar arquivar',
    excerpt:
      'Todo curso começa em Rascunho. Na aba Versões crie um rascunho de versão com resumo das mudanças e clique em Publicar versão para incrementar v1/v2/v3. É possível restaurar versões anteriores a qualquer momento.',
  },
  {
    id: 'sharing-progress-export',
    title: 'Compartilhamento, Progresso e Pacotes .sg',
    keywords: 'compartilhar permissao visualizador editor proprietario progresso csv exportar importar .sg',
    excerpt:
      'Compartilhe treinamentos com usuários ou departamentos (Visualizador, Editor ou Proprietário), acompanhe progresso com exportação CSV e exporte/importe pacotes completos (.sg) contendo capa, etapas, mídias e avaliações.',
  },
  {
    id: 'certificate-studio',
    title: 'Estúdio de Modelos de Certificado',
    keywords: 'modelo certificado template layout cores borda assinante',
    excerpt:
      'Em Gestão → Modelos de certificado crie modelos personalizados com layout, borda, cores da marca, logotipo e assinantes com pré-visualização em tempo real.',
  },
  {
    id: 'users-departments-assignments',
    title: 'Usuários, Departamentos, Atribuições e Gestão',
    keywords: 'usuario usuarios csv departamento gestor atribuicao atribuir trilha prazo obrigatorio visao geral dossie',
    excerpt:
      'Em Gestão, administre Usuários (cadastro, CSV, bloqueio, OAuth), Departamentos com gestor, Atribuições de treinamentos ou trilhas completas com prazo, Visão Geral de indicadores e Dossiê individual do colaborador.',
  },
  {
    id: 'ai-governance-admin',
    title: 'Governança de Inteligência Artificial (Admin)',
    keywords: 'governanca ia provedor claude openai gemini ollama chave quota auditoria',
    excerpt:
      'Em Gestão → Inteligência Artificial configure conexões (Anthropic, OpenAI, Gemini ou OpenAI-Compatible), teste a conexão, defina perfis/departamentos/exceções de usuários, quotas diárias/mensais e acompanhe os logs de auditoria.',
  },
];

export function searchHelpKnowledge(query: string, limit = 2): AiCitation[] {
  const tokens = Array.from(
    new Set(
      (query || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3),
    ),
  );
  if (tokens.length === 0) return [];

  const scored = HELP_KNOWLEDGE.map((entry) => {
    const haystack = `${entry.title} ${entry.keywords} ${entry.excerpt}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    let score = 0;
    for (const tok of tokens) {
      if (haystack.includes(tok)) score += 2;
    }
    return { entry, score };
  });

  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ entry }) => ({
      trainingId: '__help__',
      trainingTitle: 'Central de Ajuda',
      stepId: entry.id,
      stepTitle: entry.title,
      stepOrder: 0,
      excerpt: entry.excerpt,
    }));
}
