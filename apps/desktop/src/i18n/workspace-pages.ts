import type { Locale } from './types'

/** Copy for the Inbox, Board and Brain pages and the session details column.
 *  English defines the shape; every locale must fill all of it. */
const en = {
  board: {
    addComment: 'Add a comment',
    archive: 'Archive',
    archiveHint: 'It leaves the board. Its history is kept.',
    archiveTitle: (title: string) => `Archive “${title}”?`,
    assignee: 'Assigned to',
    columns: {
      blocked: 'Blocked',
      done: 'Done',
      ready: 'Ready',
      review: 'In review',
      running: 'Running',
      scheduled: 'Scheduled',
      todo: 'To do',
      triage: 'To sort'
    },
    comment: 'Comment',
    comments: 'Comments',
    continueInChat: 'Continue in chat',
    continuePrompt: (id: string, task: string) => `Let's continue board task ${id}:\n\n${task}`,
    create: 'Create task',
    details: 'Details',
    emptyBody: 'Add a task, assign it to a profile, and it starts on its own once it is ready.',
    emptyTitle: 'No tasks yet',
    loadFailed: 'Could not load the board',
    loading: 'Loading task…',
    moveFailed: 'Could not move the task',
    newTask: 'New task',
    newTaskHint: 'An assigned task starts on its own. Leave it unassigned to plan it first.',
    optional: '(optional)',
    result: 'Result',
    saveFailed: 'Could not save the task',
    status: 'Status',
    subtitle: 'Tasks that profiles and Bots pick up on their own. Open a card to continue it in chat.',
    title: 'Task',
    unassigned: 'Nobody',
    unavailableBody: 'The kanban plugin is turned off, or this backend is too old to have it.',
    unavailableTitle: 'The board is not available'
  },
  botDesk: {
    access: { allow: 'Allowed', ask: 'Ask me first', custom: 'Custom', off: 'Off' },
    accounts: {
      add: 'Add accounts',
      addSite: 'Add',
      apiHint: 'Faster and more reliable than the browser. The Bot walks you through it.',
      apiReady: 'API connected',
      apiSetup: 'Set up API',
      apiTask: (site: string, skill: string) =>
        `Help me connect the official API for ${site} with the ${skill} skill. Check what is set up, then tell me the exact steps I have to do myself. Never ask me for a key or password in this chat.`,
      hint: (name: string) =>
        `${name} has its own browser and is signed in only where you sign it in. It asks you before it posts, sends, deletes or pays.`,
      open: 'Open',
      openFailed: 'Could not open its browser',
      pick: 'Which accounts will it use?',
      removeHint: (name: string, site: string) =>
        `${name} stops working there. To sign it out as well, open the site first and sign out.`,
      removeTitle: (site: string) =>
        `Remove ${site}?`,
      signIn: 'Sign in',
      signedIn: 'Signed in',
      signedOut: 'Not signed in',
      strict: 'Restricts automated browsing, so keep the work light',
      unknown: 'No way to tell if it is signed in',
      website: 'Another website',
      websitePlaceholder: 'Another website, like example.com',
      cantTell: (site: string) =>
        `The window is closed. ${site} gives no sign of a login, so check it with a small task.`,
      closeFailed: 'Could not close the window',
      done: 'Done',
      notYet: (site: string) =>
        `${site} is not signed in yet. Click Sign in again and wait until the site shows your own profile.`,
      windowOpen: (site: null | string) =>
        site
          ? `Sign in to ${site} in the window that just opened. When you see the site with your own profile, come back and click Done.`
          : 'Its browser is open on your screen. Click Done when you are finished so the Bot can use it.',
      worked: (site: string) => `${site} is signed in. The Bot can use it now.`
    },
    addNote: 'Add note',
    addRoutine: 'Add routine',
    blank: 'Start blank',
    firstBot: 'Bots do ongoing work for you. Start with one of these and change anything you like.',
    jobIdeas: 'Ideas for tasks',
    jobs: {
      videoComments: {
        label: 'Answer new comments',
        prompt:
          'Find comments on my YouTube channel that have no answer yet. Draft a reply for each one worth answering and show me all drafts. Post them only after my OK. List spam separately.'
      },
      videoReview: {
        label: 'Review my videos',
        prompt:
          'Compare my last 10 YouTube videos by views, watch time and subscribers gained. Tell me what worked, what did not, and two ideas for the next video.'
      },
      videoFeed: {
        label: 'New from my subscriptions',
        prompt:
          'List new videos from the YouTube channels I follow in the last 7 days, grouped by topic. Pick the five most worth watching and say why.'
      },
      mentions: {
        label: 'Answer mentions',
        prompt:
          'Check my social accounts for new mentions, replies and comments. Draft an answer for each one worth answering and show me all drafts before you post any.'
      },
      weekPosts: {
        label: 'Plan a week of posts',
        prompt:
          'Look at what did well on my social accounts lately and draft five posts for the coming week, adapted to each network. Show me the drafts. Do not post anything.'
      },
      paidPlans: {
        label: 'What am I paying for?',
        prompt:
          'Go through my accounts and list every paid subscription or membership with price, how often it is charged and the next charge. Give me the monthly total and what looks unused. Do not cancel anything.'
      },
      missed: {
        label: 'What did I miss?',
        prompt:
          'Check my accounts for what is new since last week and give me a short summary with links.'
      }
    },
    latest: 'Latest reports',
    live: {
      alt: (name: string, page: string) => `${name} is looking at ${page}`,
      takeOver: 'Take over',
      takeOverHint: 'Stops the Bot and opens this page on your screen'
    },
    model: 'Model',
    modelDefault: 'Same as new chats',
    modelHint: 'Applies when the Bot starts a new conversation.',
    nextRun: (when: string) => `Next run ${when}`,
    noNotes: 'No notes yet.',
    noReplies: 'Nothing yet. Give it a first task above.',
    notesFailed: 'Could not save the notes',
    notesHint: 'What this Bot has learned about its job. It reads these notes in every task and adds its own.',
    notesSaved: 'Notes saved',
    notesUsed: (used: number, limit: number) => `${used} of ${limit} characters`,
    offHint: 'While something is off, tools not listed here, such as connected servers, are off too.',
    paused: 'Paused',
    permissions: 'What it may use',
    permissionsHint: 'These limits are enforced, not suggested. They apply from its next conversation.',
    queueHint: 'It is busy, so a new task waits its turn.',
    removeRoutine: 'Remove this routine?',
    routineFailed: 'Could not update the routine',
    routinePlaceholder: 'Check the open pull requests and summarize what needs me.',
    routineStarted: 'Routine started',
    routineWhat: 'What should it do each time?',
    routineWhen: 'When',
    routinesDraft:
      'When a scheduled run wants to post, send or pay, nobody is there to say yes, so it leaves you a draft.',
    routinesHint: 'Work it does on a schedule. Each run starts fresh with the job and notes above.',
    saved: 'Bot saved',
    schedules: { daily: 'Every day at 9:00', hourly: 'Every hour', weekdays: 'Weekdays at 9:00', weekly: 'Mondays at 9:00' },
    stop: 'Stop',
    stopFailed: 'Could not stop the Bot',
    tabs: { accounts: 'Accounts', notes: 'Notes', overview: 'Overview', routines: 'Routines', settings: 'Settings' },
    taskHint: 'Runs in the background. You will hear when it is done or needs you.',
    taskPlaceholder: (name: string) => `What should ${name} do next?`,
    templates: {
      youtube: {
        name: 'YouTube manager',
        role: 'Run my YouTube channel: prepare titles, descriptions and uploads, answer comments in my voice, and report how videos do. Show me everything before it goes public.'
      },
      social: {
        name: 'Social media manager',
        role: 'Look after my social accounts: draft posts for each network, watch mentions and comments, and tell me what works. Show me every post and reply before it goes out.'
      },
      subscriptions: {
        name: 'Subscriptions keeper',
        role: 'Keep an eye on what I follow and pay for: sum up new videos and posts, and track what my memberships and subscriptions cost. Never buy, change or cancel anything yourself.'
      },
      researcher: {
        name: 'Researcher',
        role: 'Research questions on the web. Compare several sources, link every claim, and finish with a short answer and what is still uncertain.'
      },
      reviewer: {
        name: 'Code reviewer',
        role: 'Review changes in my projects for bugs, security problems and missing tests. Report findings by severity with file and line. Never change code yourself.'
      },
      writer: {
        name: 'Writer',
        role: 'Draft and edit text in my voice: posts, docs and emails. Keep it short and plain. Never publish or send anything; give me the draft.'
      },
      planner: {
        name: 'Daily planner',
        role: 'Every time you run, look at my open tasks and recent chats and propose the three things that matter most today, with the first step for each.'
      }
    }
  },
  brain: {
    aboutVault: 'Where it lives',
    brokenLinks: (count: number) => `${count} links point to notes that do not exist:`,
    capture: 'Save',
    captureFailed: 'Could not save your note',
    capturePlaceholder: 'Write down an idea, a task or a fact',
    captured: 'Saved to the Brain inbox',
    changed: (path: string, when: string) => `${path}, changed ${when}`,
    checkAgain: 'Check again',
    conflict: 'This note changed on disk after you started editing. Your text is not saved yet.',
    createNote: 'Create note',
    creating: 'Creating…',
    discard: 'Discard changes',
    edit: 'Edit',
    emptyBody: 'Create a note, or save an idea above.',
    emptyTitle: 'No notes yet',
    folder: 'Folder',
    folderHint: 'Plain Markdown files. An existing Obsidian vault works too: your files are kept.',
    health: 'Health',
    healthy: 'Every folder is in place and every link works.',
    improveBody: 'Sorts the inbox, merges duplicates, and flags notes that contradict each other.',
    improveTitle: 'Tidy up notes',
    keepMine: 'Keep my version',
    keepUpToDate: 'Keep it up to date',
    linkedFrom: 'Linked from',
    loadFailed: 'Could not open the Brain',
    missingFolders: (folders: string) => `Missing folders: ${folders}`,
    newNote: 'New note',
    newNoteHint: 'Agents can read it as soon as it is saved.',
    noMatches: 'No notes match.',
    noProject: 'Open a project in chat first.',
    noSuchNote: (name: string) => `There is no note called “${name}” yet.`,
    noteName: 'Name',
    obsidianFailed: 'Could not open Obsidian',
    openObsidian: 'Open in Obsidian',
    openRules: 'Read the rules agents follow',
    runFailed: 'Could not start a session from this window',
    runNow: 'Run now',
    runsUseTokens: 'Each run is a normal agent session and uses your model quota.',
    saveFailed: 'Could not save the note',
    saved: 'Note saved',
    scheduleFailed: 'Could not change the schedule',
    scheduleFor: (title: string) => `Schedule for ${title}`,
    schedules: {
      custom: 'Custom',
      daily: 'Every day at 9:00',
      off: 'Only when I ask',
      weekly: 'Mondays at 9:00'
    },
    search: 'Search notes',
    seeJob: 'See runs and edit the job',
    setupAction: 'Create the Brain',
    setupBody:
      'The Brain is a folder of linked notes about your projects, decisions and ways of working. Agents read it before they start and update it when they finish.',
    setupFailed: 'Could not create the Brain',
    setupTitle: 'Give your agents a memory you can read',
    subtitle: 'Notes your agents read before they work and update when they finish.',
    syncBody: (project: string) => `Reads what changed in the project and updates its notes. Project: ${project}`,
    syncTitle: 'Learn from the project',
    tabAutomation: 'Automation',
    tabNotes: 'Notes',
    toSort: (count: number) => `${count} to sort`,
    unsaved: 'Unsaved changes',
    useTheirs: 'Load the new version'
  },
  confirmations: {
    clearCredential: (key: string) => `Clear ${key}?`,
    clearCredentialBody: (name: string) => `${name} disconnects until you enter it again.`,
    discard: 'Discard changes',
    discardBody: 'Your edits to this file are not saved.',
    discardTitle: (name: string) => `Close ${name}?`,
    removeServer: (name: string) => `Remove ${name}?`,
    removeServerBody: 'Its tools and settings are removed from this profile.'
  },
  inbox: {
    allow: 'Allow once',
    answerFailed: 'Could not send your answer',
    answerInSession: 'Waiting for a password, a key or an answer. Open the session to give it.',
    emptyBody: 'Approvals, questions and finished work show up here.',
    emptyTitle: 'Nothing is waiting on you',
    enterPassword: 'Enter password',
    enterSecret: (name: string) => `Enter ${name}`,
    failedJobs: 'Failed jobs',
    finished: 'Finished',
    markRead: 'Mark all as read',
    needsYou: 'Needs you',
    open: 'Open session',
    running: 'Running',
    send: 'Send answer',
    subtitle: 'Approvals, questions and failures from every session, Bot and job. Answer here and the work carries on.',
    wantsToRun: 'Wants to run a command'
  },
  sessionDetails: {
    branch: 'Branch',
    changes: 'Changes',
    changesEmpty: 'No uncommitted changes.',
    context: 'Context',
    environment: 'Environment',
    folder: 'Folder',
    model: 'Model',
    noRepo: 'This folder is not a Git repository.',
    progress: 'Progress',
    progressEmpty: 'The plan shows up here when the agent makes one.',
    review: 'Review changes',
    reviewAll: (count: number) => `Review all ${count} files`,
    running: 'Running',
    runningEmpty: 'No subagents or background commands.',
    stepsDone: (done: number, total: number) => `${done} of ${total}`,
    title: 'Session details'
  }
}

export type WorkspacePageStrings = typeof en

const pt: WorkspacePageStrings = {
  board: {
    addComment: 'Adicionar um comentário',
    archive: 'Arquivar',
    archiveHint: 'Ela sai do quadro. O histórico é mantido.',
    archiveTitle: title => `Arquivar “${title}”?`,
    assignee: 'Atribuída a',
    columns: {
      blocked: 'Bloqueadas',
      done: 'Concluídas',
      ready: 'Prontas',
      review: 'Em revisão',
      running: 'Em execução',
      scheduled: 'Agendadas',
      todo: 'A fazer',
      triage: 'Para triar'
    },
    comment: 'Comentar',
    comments: 'Comentários',
    continueInChat: 'Continuar no chat',
    continuePrompt: (id, task) => `Vamos continuar a tarefa ${id} do quadro:\n\n${task}`,
    create: 'Criar tarefa',
    details: 'Detalhes',
    emptyBody: 'Adicione uma tarefa, atribua a um perfil e ela começa sozinha quando estiver pronta.',
    emptyTitle: 'Nenhuma tarefa ainda',
    loadFailed: 'Não foi possível carregar o quadro',
    loading: 'Carregando tarefa…',
    moveFailed: 'Não foi possível mover a tarefa',
    newTask: 'Nova tarefa',
    newTaskHint: 'Uma tarefa atribuída começa sozinha. Deixe sem responsável para planejar antes.',
    optional: '(opcional)',
    result: 'Resultado',
    saveFailed: 'Não foi possível salvar a tarefa',
    status: 'Status',
    subtitle: 'Tarefas que perfis e Bots assumem sozinhos. Abra um cartão para continuar no chat.',
    title: 'Tarefa',
    unassigned: 'Ninguém',
    unavailableBody: 'O plugin kanban está desativado ou este backend é antigo demais para tê-lo.',
    unavailableTitle: 'O quadro não está disponível'
  },
  botDesk: {
    access: { allow: 'Permitido', ask: 'Perguntar antes', custom: 'Personalizado', off: 'Desligado' },
    accounts: {
      add: 'Adicionar contas',
      addSite: 'Adicionar',
      apiHint: 'Mais rápido e confiável que o navegador. O Bot guia você.',
      apiReady: 'API conectada',
      apiSetup: 'Configurar API',
      apiTask: (site: string, skill: string) =>
        `Me ajude a conectar a API oficial de ${site} com a skill ${skill}. Veja o que já está configurado e me diga os passos exatos que eu mesmo preciso fazer. Nunca me peça chave ou senha neste chat.`,
      hint: (name: string) =>
        `${name} tem um navegador próprio e só entra onde você fizer o login. Ele pergunta antes de publicar, enviar, excluir ou pagar.`,
      open: 'Abrir',
      openFailed: 'Não foi possível abrir o navegador dele',
      pick: 'Quais contas ele vai usar?',
      removeHint: (name: string, site: string) =>
        `${name} para de trabalhar ali. Para também sair da conta, abra o site antes e saia.`,
      removeTitle: (site: string) =>
        `Remover ${site}?`,
      signIn: 'Entrar',
      signedIn: 'Conectado',
      signedOut: 'Não conectado',
      strict: 'Restringe navegação automática, então use com moderação',
      unknown: 'Não dá para saber se está conectado',
      website: 'Outro site',
      websitePlaceholder: 'Outro site, como exemplo.com',
      cantTell: (site: string) =>
        `A janela foi fechada. ${site} não indica se há login, então confira com uma tarefa pequena.`,
      closeFailed: 'Não foi possível fechar a janela',
      done: 'Pronto',
      notYet: (site: string) =>
        `${site} ainda não está conectado. Clique em Entrar de novo e espere o site mostrar o seu perfil.`,
      windowOpen: (site: null | string) =>
        site
          ? `Entre no ${site} na janela que acabou de abrir. Quando o site mostrar o seu perfil, volte aqui e clique em Pronto.`
          : 'O navegador dele está aberto na sua tela. Clique em Pronto ao terminar para o Bot poder usar.',
      worked: (site: string) => `${site} está conectado. O Bot já pode usar.`
    },
    addNote: 'Adicionar nota',
    addRoutine: 'Adicionar rotina',
    blank: 'Começar do zero',
    firstBot: 'Bots cuidam de trabalho contínuo para você. Comece por um destes e mude o que quiser.',
    jobIdeas: 'Ideias de tarefas',
    jobs: {
      videoComments: {
        label: 'Responder comentários',
        prompt:
          'Encontre comentários no meu canal do YouTube ainda sem resposta. Escreva um rascunho para cada um que vale responder e me mostre todos. Publique só depois do meu OK. Liste spam à parte.'
      },
      videoReview: {
        label: 'Analisar meus vídeos',
        prompt:
          'Compare meus últimos 10 vídeos do YouTube por visualizações, tempo assistido e inscritos ganhos. Diga o que funcionou, o que não funcionou e duas ideias para o próximo vídeo.'
      },
      videoFeed: {
        label: 'Novidades das inscrições',
        prompt:
          'Liste vídeos novos dos canais do YouTube que sigo nos últimos 7 dias, agrupados por assunto. Escolha os cinco que mais valem a pena e diga por quê.'
      },
      mentions: {
        label: 'Responder menções',
        prompt:
          'Veja novas menções, respostas e comentários nas minhas redes sociais. Escreva um rascunho para cada um que vale responder e me mostre todos antes de publicar.'
      },
      weekPosts: {
        label: 'Planejar posts da semana',
        prompt:
          'Veja o que foi bem nas minhas redes ultimamente e escreva cinco posts para a próxima semana, adaptados a cada rede. Me mostre os rascunhos. Não publique nada.'
      },
      paidPlans: {
        label: 'O que estou pagando?',
        prompt:
          'Passe pelas minhas contas e liste cada assinatura paga com preço, frequência e próxima cobrança. Dê o total mensal e o que parece sem uso. Não cancele nada.'
      },
      missed: {
        label: 'O que eu perdi?',
        prompt:
          'Veja o que há de novo nas minhas contas desde a semana passada e me dê um resumo curto com links.'
      }
    },
    latest: 'Últimos relatos',
    live: {
      alt: (name: string, page: string) => `${name} está vendo ${page}`,
      takeOver: 'Assumir',
      takeOverHint: 'Para o Bot e abre esta página na sua tela'
    },
    model: 'Modelo',
    modelDefault: 'O mesmo dos novos chats',
    modelHint: 'Vale quando o Bot inicia uma nova conversa.',
    nextRun: (when: string) => `Próxima execução ${when}`,
    noNotes: 'Nenhuma nota ainda.',
    noReplies: 'Nada ainda. Dê a primeira tarefa acima.',
    notesFailed: 'Não foi possível salvar as notas',
    notesHint: 'O que este Bot aprendeu sobre o trabalho. Ele lê estas notas em toda tarefa e acrescenta as dele.',
    notesSaved: 'Notas salvas',
    notesUsed: (used: number, limit: number) => `${used} de ${limit} caracteres`,
    offHint: 'Enquanto algo estiver desligado, ferramentas fora desta lista, como servidores conectados, também ficam desligadas.',
    paused: 'Pausada',
    permissions: 'O que ele pode usar',
    permissionsHint: 'Estes limites são aplicados de verdade. Valem a partir da próxima conversa.',
    queueHint: 'Ele está ocupado, então uma nova tarefa espera a vez.',
    removeRoutine: 'Remover esta rotina?',
    routineFailed: 'Não foi possível atualizar a rotina',
    routinePlaceholder: 'Veja os pull requests abertos e resuma o que precisa de mim.',
    routineStarted: 'Rotina iniciada',
    routineWhat: 'O que ele deve fazer a cada vez?',
    routineWhen: 'Quando',
    routinesDraft:
      'Quando uma execução agendada quer publicar, enviar ou pagar, não há ninguém para autorizar, então ela deixa um rascunho para você.',
    routinesHint: 'Trabalho que ele faz em horários marcados. Cada execução começa do zero, com a função e as notas dele.',
    saved: 'Bot salvo',
    schedules: { daily: 'Todo dia às 9:00', hourly: 'A cada hora', weekdays: 'Dias úteis às 9:00', weekly: 'Segundas às 9:00' },
    stop: 'Parar',
    stopFailed: 'Não foi possível parar o Bot',
    tabs: { accounts: 'Contas', notes: 'Notas', overview: 'Visão geral', routines: 'Rotinas', settings: 'Configurações' },
    taskHint: 'Roda em segundo plano. Você é avisado quando terminar ou precisar de você.',
    taskPlaceholder: (name: string) => `O que ${name} deve fazer agora?`,
    templates: {
      youtube: {
        name: 'Gerente de YouTube',
        role: 'Cuide do meu canal do YouTube: prepare títulos, descrições e envios, responda comentários na minha voz e relate como os vídeos vão. Me mostre tudo antes de ficar público.'
      },
      social: {
        name: 'Gerente de redes sociais',
        role: 'Cuide das minhas redes sociais: escreva posts para cada rede, acompanhe menções e comentários e diga o que funciona. Me mostre cada post e resposta antes de sair.'
      },
      subscriptions: {
        name: 'Cuidador de assinaturas',
        role: 'Acompanhe o que sigo e pago: resuma vídeos e posts novos e controle quanto custam minhas assinaturas. Nunca compre, altere ou cancele nada por conta própria.'
      },
      researcher: {
        name: 'Pesquisador',
        role: 'Pesquise perguntas na web. Compare várias fontes, coloque link em cada afirmação e termine com uma resposta curta e o que ainda é incerto.'
      },
      reviewer: {
        name: 'Revisor de código',
        role: 'Revise mudanças nos meus projetos em busca de bugs, falhas de segurança e testes ausentes. Relate por gravidade, com arquivo e linha. Nunca altere o código.'
      },
      writer: {
        name: 'Redator',
        role: 'Escreva e edite textos na minha voz: posts, documentos e emails. Curto e simples. Nunca publique nem envie nada; me entregue o rascunho.'
      },
      planner: {
        name: 'Planejador diário',
        role: 'A cada execução, veja minhas tarefas abertas e conversas recentes e proponha as três coisas mais importantes de hoje, com o primeiro passo de cada uma.'
      }
    }
  },
  brain: {
    aboutVault: 'Onde fica',
    brokenLinks: count => `${count} links apontam para notas que não existem:`,
    capture: 'Salvar',
    captureFailed: 'Não foi possível salvar sua nota',
    capturePlaceholder: 'Anote uma ideia, uma tarefa ou um fato',
    captured: 'Salvo na caixa de entrada do Cérebro',
    changed: (path, when) => `${path}, alterada ${when}`,
    checkAgain: 'Verificar de novo',
    conflict: 'Esta nota mudou no disco depois que você começou a editar. Seu texto ainda não foi salvo.',
    createNote: 'Criar nota',
    creating: 'Criando…',
    discard: 'Descartar alterações',
    edit: 'Editar',
    emptyBody: 'Crie uma nota ou salve uma ideia acima.',
    emptyTitle: 'Nenhuma nota ainda',
    folder: 'Pasta',
    folderHint: 'Arquivos Markdown simples. Um cofre do Obsidian também serve: seus arquivos são mantidos.',
    health: 'Saúde',
    healthy: 'Todas as pastas existem e todos os links funcionam.',
    improveBody: 'Organiza a caixa de entrada, une duplicatas e marca notas que se contradizem.',
    improveTitle: 'Organizar as notas',
    keepMine: 'Manter a minha versão',
    keepUpToDate: 'Manter atualizado',
    linkedFrom: 'Citada em',
    loadFailed: 'Não foi possível abrir o Cérebro',
    missingFolders: folders => `Pastas ausentes: ${folders}`,
    newNote: 'Nova nota',
    newNoteHint: 'Os agentes podem ler assim que for salva.',
    noMatches: 'Nenhuma nota corresponde.',
    noProject: 'Abra um projeto no chat primeiro.',
    noSuchNote: name => `Ainda não existe uma nota chamada “${name}”.`,
    noteName: 'Nome',
    obsidianFailed: 'Não foi possível abrir o Obsidian',
    openObsidian: 'Abrir no Obsidian',
    openRules: 'Ler as regras que os agentes seguem',
    runFailed: 'Não foi possível iniciar uma sessão nesta janela',
    runNow: 'Executar agora',
    runsUseTokens: 'Cada execução é uma sessão normal do agente e usa a cota do seu modelo.',
    saveFailed: 'Não foi possível salvar a nota',
    saved: 'Nota salva',
    scheduleFailed: 'Não foi possível alterar o agendamento',
    scheduleFor: title => `Agendamento de ${title}`,
    schedules: {
      custom: 'Personalizado',
      daily: 'Todo dia às 9:00',
      off: 'Só quando eu pedir',
      weekly: 'Segundas às 9:00'
    },
    search: 'Pesquisar notas',
    seeJob: 'Ver execuções e editar a tarefa',
    setupAction: 'Criar o Cérebro',
    setupBody:
      'O Cérebro é uma pasta de notas interligadas sobre seus projetos, decisões e jeitos de trabalhar. Os agentes leem antes de começar e atualizam ao terminar.',
    setupFailed: 'Não foi possível criar o Cérebro',
    setupTitle: 'Dê aos seus agentes uma memória que você pode ler',
    subtitle: 'Notas que seus agentes leem antes de trabalhar e atualizam ao terminar.',
    syncBody: project => `Lê o que mudou no projeto e atualiza as notas dele. Projeto: ${project}`,
    syncTitle: 'Aprender com o projeto',
    tabAutomation: 'Automação',
    tabNotes: 'Notas',
    toSort: count => `${count} para organizar`,
    unsaved: 'Alterações não salvas',
    useTheirs: 'Carregar a nova versão'
  },
  confirmations: {
    clearCredential: (key: string) => `Apagar ${key}?`,
    clearCredentialBody: (name: string) => `${name} fica desconectado até você inserir de novo.`,
    discard: 'Descartar alterações',
    discardBody: 'Suas edições neste arquivo não foram salvas.',
    discardTitle: (name: string) => `Fechar ${name}?`,
    removeServer: (name: string) => `Remover ${name}?`,
    removeServerBody: 'As ferramentas e configurações dele saem deste perfil.'
  },
  inbox: {
    allow: 'Permitir uma vez',
    answerFailed: 'Não foi possível enviar sua resposta',
    answerInSession: 'Aguardando uma senha, uma chave ou uma resposta. Abra a sessão para informar.',
    emptyBody: 'Aprovações, perguntas e trabalhos concluídos aparecem aqui.',
    emptyTitle: 'Nada está esperando por você',
    enterPassword: 'Inserir senha',
    enterSecret: (name: string) => `Inserir ${name}`,
    failedJobs: 'Tarefas com falha',
    finished: 'Concluídas',
    markRead: 'Marcar tudo como lido',
    needsYou: 'Precisam de você',
    open: 'Abrir sessão',
    running: 'Em execução',
    send: 'Enviar resposta',
    subtitle:
      'Aprovações, perguntas e falhas de todas as sessões, Bots e tarefas. Responda aqui e o trabalho continua.',
    wantsToRun: 'Quer executar um comando'
  },
  sessionDetails: {
    branch: 'Branch',
    changes: 'Alterações',
    changesEmpty: 'Nenhuma alteração sem commit.',
    context: 'Contexto',
    environment: 'Ambiente',
    folder: 'Pasta',
    model: 'Modelo',
    noRepo: 'Esta pasta não é um repositório Git.',
    progress: 'Progresso',
    progressEmpty: 'O plano aparece aqui quando o agente criar um.',
    review: 'Revisar alterações',
    reviewAll: count => `Revisar todos os ${count} arquivos`,
    running: 'Em execução',
    runningEmpty: 'Nenhum subagente ou comando em segundo plano.',
    stepsDone: (done, total) => `${done} de ${total}`,
    title: 'Detalhes da sessão'
  }
}

const ja: WorkspacePageStrings = {
  board: {
    addComment: 'コメントを追加',
    archive: 'アーカイブ',
    archiveHint: 'ボードから外れますが、履歴は残ります。',
    archiveTitle: title => `「${title}」をアーカイブしますか？`,
    assignee: '担当',
    columns: {
      blocked: 'ブロック中',
      done: '完了',
      ready: '準備完了',
      review: 'レビュー中',
      running: '実行中',
      scheduled: '予定',
      todo: '未着手',
      triage: '未整理'
    },
    comment: 'コメント',
    comments: 'コメント',
    continueInChat: 'チャットで続ける',
    continuePrompt: (id, task) => `ボードのタスク ${id} を続けましょう:\n\n${task}`,
    create: 'タスクを作成',
    details: '詳細',
    emptyBody: 'タスクを追加してプロファイルに割り当てると、準備ができ次第自動で始まります。',
    emptyTitle: 'タスクはまだありません',
    loadFailed: 'ボードを読み込めませんでした',
    loading: 'タスクを読み込み中…',
    moveFailed: 'タスクを移動できませんでした',
    newTask: '新しいタスク',
    newTaskHint: '担当を決めたタスクは自動で始まります。先に計画する場合は担当なしにしてください。',
    optional: '(任意)',
    result: '結果',
    saveFailed: 'タスクを保存できませんでした',
    status: 'ステータス',
    subtitle: 'プロファイルと Bot が自動で取り組むタスクです。カードを開くとチャットで続けられます。',
    title: 'タスク',
    unassigned: '担当なし',
    unavailableBody: 'kanban プラグインが無効か、バックエンドが古く対応していません。',
    unavailableTitle: 'ボードを利用できません'
  },
  botDesk: {
    access: { allow: '許可', ask: '先に確認', custom: 'カスタム', off: 'オフ' },
    accounts: {
      add: 'アカウントを追加',
      addSite: '追加',
      apiHint: 'ブラウザより速く確実です。手順はボットが案内します。',
      apiReady: 'API 接続済み',
      apiSetup: 'API を設定',
      apiTask: (site: string, skill: string) =>
        `${skill} スキルを使って ${site} の公式 API を接続するのを手伝って。設定済みのものを確認し、私が自分で行う手順を正確に教えて。このチャットでキーやパスワードを尋ねないで。`,
      hint: (name: string) =>
        `${name} は専用のブラウザを持ち、あなたがログインしたサイトだけを使います。投稿、送信、削除、支払いの前には必ず確認します。`,
      open: '開く',
      openFailed: 'ブラウザを開けませんでした',
      pick: 'どのアカウントを使いますか？',
      removeHint: (name: string, site: string) =>
        `${name} はそこで作業しなくなります。ログアウトもするには、先にサイトを開いてログアウトしてください。`,
      removeTitle: (site: string) =>
        `${site} を外しますか？`,
      signIn: 'ログイン',
      signedIn: 'ログイン済み',
      signedOut: '未ログイン',
      strict: '自動操作を制限しているサイトなので、控えめに使ってください',
      unknown: 'ログイン状態を確認できません',
      website: 'ほかのサイト',
      websitePlaceholder: 'ほかのサイト（例: example.com）',
      cantTell: (site: string) =>
        `ウィンドウを閉じました。${site} はログイン状態を確認できないため、小さなタスクで試してください。`,
      closeFailed: 'ウィンドウを閉じられませんでした',
      done: '完了',
      notYet: (site: string) =>
        `${site} はまだログインしていません。もう一度「ログイン」を押し、自分のプロフィールが表示されるまで待ってください。`,
      windowOpen: (site: null | string) =>
        site
          ? `開いたウィンドウで ${site} にログインしてください。自分のプロフィールが表示されたら、ここに戻って「完了」を押します。`
          : 'ボットのブラウザが画面に開いています。終わったら「完了」を押すと、ボットが使えるようになります。',
      worked: (site: string) => `${site} にログインしました。ボットが使えます。`
    },
    addNote: 'メモを追加',
    addRoutine: 'ルーティンを追加',
    blank: '空白から始める',
    firstBot: 'ボットは継続的な仕事を任せられる相手です。どれかから始めて、自由に変更できます。',
    jobIdeas: 'タスクの例',
    jobs: {
      videoComments: {
        label: '新しいコメントに返信',
        prompt:
          '私の YouTube チャンネルでまだ返信していないコメントを探し、返信する価値のあるものに下書きを書いてすべて見せて。投稿は私の OK の後だけ。スパムは別に一覧にして。'
      },
      videoReview: {
        label: '動画を振り返る',
        prompt:
          '直近 10 本の YouTube 動画を視聴回数、総再生時間、登録者の増加で比べ、良かった点、悪かった点、次の動画の案を 2 つ教えて。'
      },
      videoFeed: {
        label: '登録チャンネルの新着',
        prompt:
          '登録している YouTube チャンネルの過去 7 日間の新着動画をテーマ別にまとめ、特に見る価値のある 5 本を理由つきで選んで。'
      },
      mentions: {
        label: 'メンションに返信',
        prompt:
          'SNS の新しいメンション、返信、コメントを確認し、返信する価値のあるものに下書きを書いて。投稿する前にすべて見せて。'
      },
      weekPosts: {
        label: '1 週間分の投稿を計画',
        prompt:
          '最近 SNS で反応が良かったものを調べ、来週の投稿を 5 件、各サービスに合わせて下書きして見せて。投稿はしないで。'
      },
      paidPlans: {
        label: '何に払っている？',
        prompt:
          '私のアカウントを確認し、有料の定期購入をすべて、料金、頻度、次の請求日とともに一覧にして。月額の合計と使っていなさそうなものも教えて。解約はしないで。'
      },
      missed: {
        label: '見逃したものは？',
        prompt:
          '先週以降の新着をアカウントごとに確認し、リンクつきで短くまとめて。'
      }
    },
    latest: '最新の報告',
    live: {
      alt: (name: string, page: string) => `${name} は ${page} を見ています`,
      takeOver: '引き継ぐ',
      takeOverHint: 'ボットを止めて、このページを画面に開きます'
    },
    model: 'モデル',
    modelDefault: '新しいチャットと同じ',
    modelHint: 'ボットが新しい会話を始めるときに適用されます。',
    nextRun: (when: string) => `次回 ${when}`,
    noNotes: 'メモはまだありません。',
    noReplies: 'まだありません。上から最初のタスクを頼みましょう。',
    notesFailed: 'メモを保存できませんでした',
    notesHint: 'このボットが仕事について学んだことです。毎回読み、自分でも追記します。',
    notesSaved: 'メモを保存しました',
    notesUsed: (used: number, limit: number) => `${limit} 文字中 ${used} 文字`,
    offHint: '何かがオフの間は、接続済みサーバーなど、ここにないツールもオフになります。',
    paused: '一時停止中',
    permissions: '使用できるもの',
    permissionsHint: 'この制限は必ず守られます。次の会話から適用されます。',
    queueHint: '作業中のため、新しいタスクは順番を待ちます。',
    removeRoutine: 'このルーティンを削除しますか？',
    routineFailed: 'ルーティンを更新できませんでした',
    routinePlaceholder: '未処理のプルリクエストを確認し、私の対応が必要なものをまとめる。',
    routineStarted: 'ルーティンを開始しました',
    routineWhat: '毎回何をしますか？',
    routineWhen: '実行時刻',
    routinesDraft:
      '予定実行中に投稿、送信、支払いが必要になっても承認する人がいないため、下書きを残します。',
    routinesHint: '決まった時刻に行う仕事です。毎回、役割とメモだけを持って新しく始まります。',
    saved: 'ボットを保存しました',
    schedules: { daily: '毎日 9:00', hourly: '毎時', weekdays: '平日 9:00', weekly: '毎週月曜 9:00' },
    stop: '停止',
    stopFailed: 'ボットを停止できませんでした',
    tabs: { accounts: 'アカウント', notes: 'メモ', overview: '概要', routines: 'ルーティン', settings: '設定' },
    taskHint: 'バックグラウンドで実行され、完了時や確認が必要なときに通知します。',
    taskPlaceholder: (name: string) => `${name} に次に何を頼みますか？`,
    templates: {
      youtube: {
        name: 'YouTube 担当',
        role: '私の YouTube チャンネルを運営して。タイトル、説明、アップロードを準備し、私の口調でコメントに返信し、動画の成績を報告して。公開前にすべて見せて。'
      },
      social: {
        name: 'SNS 担当',
        role: '私の SNS を管理して。各サービス向けの投稿を下書きし、メンションとコメントを見守り、何が効果的か教えて。投稿と返信は必ず出す前に見せて。'
      },
      subscriptions: {
        name: 'サブスク管理',
        role: 'フォロー中のものと支払い中のものを見守って。新しい動画や投稿をまとめ、定期購入の費用を把握して。購入、変更、解約は自分でしないで。'
      },
      researcher: {
        name: 'リサーチャー',
        role: 'Web で調査する。複数の情報源を比べ、すべての主張にリンクを付け、短い答えとまだ不確かな点で締めくくる。'
      },
      reviewer: {
        name: 'コードレビュアー',
        role: 'プロジェクトの変更について、バグ、セキュリティ問題、テスト不足を調べる。重大度順にファイルと行を添えて報告する。コードは変更しない。'
      },
      writer: {
        name: 'ライター',
        role: '投稿、文書、メールを私の文体で書き、直す。短く平易に。公開や送信はせず、下書きを渡す。'
      },
      planner: {
        name: 'デイリープランナー',
        role: '実行のたびに未完了のタスクと最近のチャットを見て、今日最も重要な三つと、それぞれの最初の一歩を提案する。'
      }
    }
  },
  brain: {
    aboutVault: '保存場所',
    brokenLinks: count => `存在しないノートへのリンクが ${count} 件あります:`,
    capture: '保存',
    captureFailed: 'メモを保存できませんでした',
    capturePlaceholder: 'アイデア、タスク、事実を書き留める',
    captured: 'ブレインの受信箱に保存しました',
    changed: (path, when) => `${path}、更新: ${when}`,
    checkAgain: '再確認',
    conflict: '編集を始めた後に、このノートがディスク上で変更されました。入力内容はまだ保存されていません。',
    createNote: 'ノートを作成',
    creating: '作成中…',
    discard: '変更を破棄',
    edit: '編集',
    emptyBody: 'ノートを作成するか、上の欄からアイデアを保存してください。',
    emptyTitle: 'ノートはまだありません',
    folder: 'フォルダー',
    folderHint: '通常の Markdown ファイルです。既存の Obsidian 保管庫も使え、ファイルは保持されます。',
    health: '状態',
    healthy: 'フォルダーはすべて揃い、リンクもすべて有効です。',
    improveBody: '受信箱を整理し、重複をまとめ、矛盾するノートに印を付けます。',
    improveTitle: 'ノートを整理',
    keepMine: '自分の版を残す',
    keepUpToDate: '最新の状態に保つ',
    linkedFrom: 'リンク元',
    loadFailed: 'ブレインを開けませんでした',
    missingFolders: folders => `不足しているフォルダー: ${folders}`,
    newNote: '新しいノート',
    newNoteHint: '保存するとすぐにエージェントが読めます。',
    noMatches: '一致するノートはありません。',
    noProject: '先にチャットでプロジェクトを開いてください。',
    noSuchNote: name => `「${name}」というノートはまだありません。`,
    noteName: '名前',
    obsidianFailed: 'Obsidian を開けませんでした',
    openObsidian: 'Obsidian で開く',
    openRules: 'エージェントが従うルールを読む',
    runFailed: 'このウィンドウからセッションを開始できませんでした',
    runNow: '今すぐ実行',
    runsUseTokens: '実行ごとに通常のエージェントセッションとなり、モデルの利用枠を使います。',
    saveFailed: 'ノートを保存できませんでした',
    saved: 'ノートを保存しました',
    scheduleFailed: 'スケジュールを変更できませんでした',
    scheduleFor: title => `${title}のスケジュール`,
    schedules: { custom: 'カスタム', daily: '毎日 9:00', off: '手動のみ', weekly: '毎週月曜 9:00' },
    search: 'ノートを検索',
    seeJob: '実行履歴の確認とジョブの編集',
    setupAction: 'ブレインを作成',
    setupBody:
      'ブレインは、プロジェクト、決定事項、作業の進め方をまとめた相互リンク付きノートのフォルダーです。エージェントは作業前に読み、終わったら更新します。',
    setupFailed: 'ブレインを作成できませんでした',
    setupTitle: 'エージェントに、あなたも読める記憶を',
    subtitle: 'エージェントが作業前に読み、終わったら更新するノートです。',
    syncBody: project => `プロジェクトの変更を読み取り、ノートを更新します。プロジェクト: ${project}`,
    syncTitle: 'プロジェクトから学ぶ',
    tabAutomation: '自動化',
    tabNotes: 'ノート',
    toSort: count => `未整理 ${count} 件`,
    unsaved: '未保存の変更',
    useTheirs: '新しい版を読み込む'
  },
  confirmations: {
    clearCredential: (key: string) => `${key} を消去しますか？`,
    clearCredentialBody: (name: string) => `再入力するまで ${name} は切断されます。`,
    discard: '変更を破棄',
    discardBody: 'このファイルの編集内容は保存されていません。',
    discardTitle: (name: string) => `${name} を閉じますか？`,
    removeServer: (name: string) => `${name} を削除しますか？`,
    removeServerBody: 'ツールと設定がこのプロファイルから削除されます。'
  },
  inbox: {
    allow: '今回だけ許可',
    answerFailed: '回答を送信できませんでした',
    answerInSession: 'パスワード、キー、または回答を待っています。セッションを開いて入力してください。',
    emptyBody: '承認、質問、完了した作業がここに表示されます。',
    emptyTitle: '対応待ちはありません',
    enterPassword: 'パスワードを入力',
    enterSecret: (name: string) => `${name} を入力`,
    failedJobs: '失敗したジョブ',
    finished: '完了',
    markRead: 'すべて既読にする',
    needsYou: '対応が必要',
    open: 'セッションを開く',
    running: '実行中',
    send: '回答を送信',
    subtitle: 'すべてのセッション、Bot、ジョブの承認、質問、失敗です。ここで答えると作業が続きます。',
    wantsToRun: 'コマンドの実行を求めています'
  },
  sessionDetails: {
    branch: 'ブランチ',
    changes: '変更',
    changesEmpty: '未コミットの変更はありません。',
    context: 'コンテキスト',
    environment: '環境',
    folder: 'フォルダー',
    model: 'モデル',
    noRepo: 'このフォルダーは Git リポジトリではありません。',
    progress: '進捗',
    progressEmpty: 'エージェントが計画を立てるとここに表示されます。',
    review: '変更を確認',
    reviewAll: count => `${count} 個のファイルをすべて確認`,
    running: '実行中',
    runningEmpty: 'サブエージェントやバックグラウンドコマンドはありません。',
    stepsDone: (done, total) => `${done} / ${total}`,
    title: 'セッションの詳細'
  }
}

const zh: WorkspacePageStrings = {
  board: {
    addComment: '添加评论',
    archive: '归档',
    archiveHint: '它会离开看板，历史记录会保留。',
    archiveTitle: title => `归档“${title}”？`,
    assignee: '负责人',
    columns: {
      blocked: '受阻',
      done: '已完成',
      ready: '就绪',
      review: '审查中',
      running: '运行中',
      scheduled: '已排期',
      todo: '待办',
      triage: '待整理'
    },
    comment: '评论',
    comments: '评论',
    continueInChat: '在聊天中继续',
    continuePrompt: (id, task) => `我们继续看板任务 ${id}：\n\n${task}`,
    create: '创建任务',
    details: '详情',
    emptyBody: '添加任务并分配给一个配置，就绪后会自动开始。',
    emptyTitle: '还没有任务',
    loadFailed: '无法加载看板',
    loading: '正在加载任务…',
    moveFailed: '无法移动任务',
    newTask: '新建任务',
    newTaskHint: '已分配的任务会自动开始。想先规划就不要分配。',
    optional: '（可选）',
    result: '结果',
    saveFailed: '无法保存任务',
    status: '状态',
    subtitle: '配置和 Bot 会自动处理的任务。打开卡片可在聊天中继续。',
    title: '任务',
    unassigned: '无人',
    unavailableBody: 'kanban 插件已关闭，或此后端版本过旧。',
    unavailableTitle: '看板不可用'
  },
  botDesk: {
    access: { allow: '允许', ask: '先询问我', custom: '自定义', off: '关闭' },
    accounts: {
      add: '添加账号',
      addSite: '添加',
      apiHint: '比浏览器更快更可靠。Bot 会一步步带你完成。',
      apiReady: 'API 已连接',
      apiSetup: '设置 API',
      apiTask: (site: string, skill: string) =>
        `帮我用 ${skill} 技能连接 ${site} 的官方 API。先检查已经设置了什么，再告诉我需要自己完成的具体步骤。不要在这个对话里向我索要密钥或密码。`,
      hint: (name: string) =>
        `${name} 有自己的浏览器，只在你登录过的网站上保持登录。发布、发送、删除或付款之前都会先问你。`,
      open: '打开',
      openFailed: '无法打开它的浏览器',
      pick: '它会使用哪些账号？',
      removeHint: (name: string, site: string) =>
        `${name} 将不再在那里工作。如果还要退出登录，请先打开网站并退出。`,
      removeTitle: (site: string) =>
        `移除 ${site}？`,
      signIn: '登录',
      signedIn: '已登录',
      signedOut: '未登录',
      strict: '该网站限制自动浏览，请适度使用',
      unknown: '无法判断是否已登录',
      website: '其他网站',
      websitePlaceholder: '其他网站，例如 example.com',
      cantTell: (site: string) =>
        `窗口已关闭。${site} 无法显示登录状态，请用一个小任务确认。`,
      closeFailed: '无法关闭窗口',
      done: '完成',
      notYet: (site: string) =>
        `${site} 还没有登录。请再次点击“登录”，等网站显示你的个人资料。`,
      windowOpen: (site: null | string) =>
        site
          ? `请在刚打开的窗口中登录 ${site}。看到自己的个人资料后，回到这里点击“完成”。`
          : '它的浏览器已在你的屏幕上打开。用完后点击“完成”，Bot 才能使用。',
      worked: (site: string) => `${site} 已登录，Bot 现在可以使用。`
    },
    addNote: '添加笔记',
    addRoutine: '添加例行任务',
    blank: '从空白开始',
    firstBot: 'Bot 为你处理持续性的工作。从下面选一个开始，任何内容都可以修改。',
    jobIdeas: '任务建议',
    jobs: {
      videoComments: {
        label: '回复新评论',
        prompt:
          '找出我 YouTube 频道上还没有回复的评论，为值得回复的逐条起草回复并全部给我看。得到我的同意后才发布。垃圾评论单独列出。'
      },
      videoReview: {
        label: '回顾我的视频',
        prompt:
          '按观看次数、观看时长和新增订阅者比较我最近 10 个 YouTube 视频。告诉我哪些有效、哪些无效，并给出两个下期视频的点子。'
      },
      videoFeed: {
        label: '订阅频道新内容',
        prompt:
          '列出我关注的 YouTube 频道最近 7 天的新视频，按主题分组。选出最值得看的五个并说明原因。'
      },
      mentions: {
        label: '回复提及',
        prompt:
          '查看我社交账号上的新提及、回复和评论，为值得回复的逐条起草回复，发布前全部给我看。'
      },
      weekPosts: {
        label: '规划一周的帖子',
        prompt:
          '看看我的社交账号最近哪些内容表现好，为下周起草五条帖子并适配每个平台。把草稿给我看，不要发布。'
      },
      paidPlans: {
        label: '我在为什么付费？',
        prompt:
          '检查我的账号，列出每个付费订阅或会员的价格、扣费周期和下次扣费时间。给出每月总额和看起来没在用的项目。不要取消任何东西。'
      },
      missed: {
        label: '我错过了什么？',
        prompt:
          '查看我的账号自上周以来的新内容，给我一份带链接的简短总结。'
      }
    },
    latest: '最新汇报',
    live: {
      alt: (name: string, page: string) => `${name} 正在查看 ${page}`,
      takeOver: '接管',
      takeOverHint: '停止 Bot 并在你的屏幕上打开此页面'
    },
    model: '模型',
    modelDefault: '与新聊天相同',
    modelHint: '在 Bot 开始新对话时生效。',
    nextRun: (when: string) => `下次运行 ${when}`,
    noNotes: '还没有笔记。',
    noReplies: '暂时没有。在上面给它第一个任务吧。',
    notesFailed: '无法保存笔记',
    notesHint: '这个 Bot 对自己工作的了解。它每次任务都会阅读，并自行补充。',
    notesSaved: '笔记已保存',
    notesUsed: (used: number, limit: number) => `${used} / ${limit} 个字符`,
    offHint: '只要有一项关闭，未列出的工具（例如已连接的服务器）也会关闭。',
    paused: '已暂停',
    permissions: '它可以使用什么',
    permissionsHint: '这些限制会强制执行，从下一次对话开始生效。',
    queueHint: '它正在忙，新任务会排队等候。',
    removeRoutine: '移除这个例行任务？',
    routineFailed: '无法更新例行任务',
    routinePlaceholder: '检查未处理的拉取请求，总结需要我处理的内容。',
    routineStarted: '例行任务已开始',
    routineWhat: '每次要做什么？',
    routineWhen: '时间',
    routinesDraft:
      '定时运行需要发布、发送或付款时没有人能批准，因此它会给你留下草稿。',
    routinesHint: '按计划执行的工作。每次运行都只带着职责和笔记重新开始。',
    saved: 'Bot 已保存',
    schedules: { daily: '每天 9:00', hourly: '每小时', weekdays: '工作日 9:00', weekly: '每周一 9:00' },
    stop: '停止',
    stopFailed: '无法停止 Bot',
    tabs: { accounts: '账号', notes: '笔记', overview: '概览', routines: '例行任务', settings: '设置' },
    taskHint: '在后台运行，完成或需要你时会通知你。',
    taskPlaceholder: (name: string) => `接下来让 ${name} 做什么？`,
    templates: {
      youtube: {
        name: 'YouTube 经理',
        role: '运营我的 YouTube 频道：准备标题、简介和上传，用我的口吻回复评论，并汇报视频表现。公开之前全部给我看。'
      },
      social: {
        name: '社交媒体经理',
        role: '打理我的社交账号：为每个平台起草帖子，关注提及和评论，并告诉我什么有效。每条帖子和回复发出前都要给我看。'
      },
      subscriptions: {
        name: '订阅管家',
        role: '留意我关注和付费的内容：总结新视频和新帖子，并跟踪会员和订阅的费用。绝不要自行购买、更改或取消。'
      },
      researcher: {
        name: '研究员',
        role: '在网上调研问题。比较多个来源，为每个结论附上链接，最后给出简短答案和仍不确定之处。'
      },
      reviewer: {
        name: '代码审查员',
        role: '审查我项目中的改动，查找缺陷、安全问题和缺失的测试。按严重程度报告，附文件和行号。绝不自行修改代码。'
      },
      writer: {
        name: '写作助手',
        role: '用我的口吻起草和修改文字：帖子、文档和邮件。简短直白。绝不发布或发送，只交给我草稿。'
      },
      planner: {
        name: '每日规划',
        role: '每次运行时查看我的未完成任务和最近聊天，提出今天最重要的三件事，以及每件事的第一步。'
      }
    }
  },
  brain: {
    aboutVault: '存放位置',
    brokenLinks: count => `有 ${count} 个链接指向不存在的笔记：`,
    capture: '保存',
    captureFailed: '无法保存你的笔记',
    capturePlaceholder: '记下一个想法、任务或事实',
    captured: '已保存到大脑收件箱',
    changed: (path, when) => `${path}，更改于 ${when}`,
    checkAgain: '重新检查',
    conflict: '你开始编辑后，磁盘上的这篇笔记发生了更改。你的内容尚未保存。',
    createNote: '创建笔记',
    creating: '正在创建…',
    discard: '放弃更改',
    edit: '编辑',
    emptyBody: '创建一篇笔记，或在上方保存一个想法。',
    emptyTitle: '还没有笔记',
    folder: '文件夹',
    folderHint: '普通的 Markdown 文件。也可使用现有的 Obsidian 库，你的文件会保留。',
    health: '健康状况',
    healthy: '所有文件夹都在，所有链接都有效。',
    improveBody: '整理收件箱、合并重复内容，并标记互相矛盾的笔记。',
    improveTitle: '整理笔记',
    keepMine: '保留我的版本',
    keepUpToDate: '保持最新',
    linkedFrom: '被引用于',
    loadFailed: '无法打开大脑',
    missingFolders: folders => `缺少文件夹：${folders}`,
    newNote: '新建笔记',
    newNoteHint: '保存后智能体即可读取。',
    noMatches: '没有匹配的笔记。',
    noProject: '请先在聊天中打开一个项目。',
    noSuchNote: name => `还没有名为“${name}”的笔记。`,
    noteName: '名称',
    obsidianFailed: '无法打开 Obsidian',
    openObsidian: '在 Obsidian 中打开',
    openRules: '查看智能体遵循的规则',
    runFailed: '无法从此窗口启动会话',
    runNow: '立即运行',
    runsUseTokens: '每次运行都是一个普通的智能体会话，会使用你的模型额度。',
    saveFailed: '无法保存笔记',
    saved: '笔记已保存',
    scheduleFailed: '无法更改计划',
    scheduleFor: title => `${title}的计划`,
    schedules: { custom: '自定义', daily: '每天 9:00', off: '仅在我要求时', weekly: '每周一 9:00' },
    search: '搜索笔记',
    seeJob: '查看运行记录并编辑任务',
    setupAction: '创建大脑',
    setupBody: '大脑是一个由互相链接的笔记组成的文件夹，记录你的项目、决定和工作方式。智能体开工前阅读，完成后更新。',
    setupFailed: '无法创建大脑',
    setupTitle: '给智能体一份你也能读的记忆',
    subtitle: '智能体工作前阅读、完成后更新的笔记。',
    syncBody: project => `读取项目中的更改并更新笔记。项目：${project}`,
    syncTitle: '从项目中学习',
    tabAutomation: '自动化',
    tabNotes: '笔记',
    toSort: count => `${count} 条待整理`,
    unsaved: '未保存的更改',
    useTheirs: '加载新版本'
  },
  confirmations: {
    clearCredential: (key: string) => `清除 ${key}？`,
    clearCredentialBody: (name: string) => `重新输入前，${name} 将断开连接。`,
    discard: '放弃更改',
    discardBody: '对此文件的修改尚未保存。',
    discardTitle: (name: string) => `关闭 ${name}？`,
    removeServer: (name: string) => `移除 ${name}？`,
    removeServerBody: '其工具和设置将从此配置中移除。'
  },
  inbox: {
    allow: '允许一次',
    answerFailed: '无法发送你的回答',
    answerInSession: '正在等待密码、密钥或回答。请打开会话提供。',
    emptyBody: '审批、提问和已完成的工作会显示在这里。',
    emptyTitle: '没有等待你处理的事项',
    enterPassword: '输入密码',
    enterSecret: (name: string) => `输入 ${name}`,
    failedJobs: '失败的任务',
    finished: '已完成',
    markRead: '全部标为已读',
    needsYou: '需要你处理',
    open: '打开会话',
    running: '运行中',
    send: '发送回答',
    subtitle: '来自所有会话、Bot 和任务的审批、提问和失败。在这里回答，工作就会继续。',
    wantsToRun: '想要运行一条命令'
  },
  sessionDetails: {
    branch: '分支',
    changes: '更改',
    changesEmpty: '没有未提交的更改。',
    context: '上下文',
    environment: '环境',
    folder: '文件夹',
    model: '模型',
    noRepo: '此文件夹不是 Git 仓库。',
    progress: '进度',
    progressEmpty: '智能体制定计划后会显示在这里。',
    review: '查看更改',
    reviewAll: count => `查看全部 ${count} 个文件`,
    running: '运行中',
    runningEmpty: '没有子智能体或后台命令。',
    stepsDone: (done, total) => `${done} / ${total}`,
    title: '会话详情'
  }
}

const zhHant: WorkspacePageStrings = {
  board: {
    addComment: '新增留言',
    archive: '封存',
    archiveHint: '它會離開看板，歷史記錄會保留。',
    archiveTitle: title => `封存「${title}」？`,
    assignee: '負責人',
    columns: {
      blocked: '受阻',
      done: '已完成',
      ready: '就緒',
      review: '審查中',
      running: '執行中',
      scheduled: '已排程',
      todo: '待辦',
      triage: '待整理'
    },
    comment: '留言',
    comments: '留言',
    continueInChat: '在聊天中繼續',
    continuePrompt: (id, task) => `我們繼續看板任務 ${id}：\n\n${task}`,
    create: '建立任務',
    details: '詳細資料',
    emptyBody: '新增任務並指派給一個設定檔，就緒後會自動開始。',
    emptyTitle: '還沒有任務',
    loadFailed: '無法載入看板',
    loading: '正在載入任務…',
    moveFailed: '無法移動任務',
    newTask: '新增任務',
    newTaskHint: '已指派的任務會自動開始。想先規劃就不要指派。',
    optional: '（選填）',
    result: '結果',
    saveFailed: '無法儲存任務',
    status: '狀態',
    subtitle: '設定檔和 Bot 會自動處理的任務。開啟卡片可在聊天中繼續。',
    title: '任務',
    unassigned: '無人',
    unavailableBody: 'kanban 外掛已關閉，或此後端版本過舊。',
    unavailableTitle: '看板無法使用'
  },
  botDesk: {
    access: { allow: '允許', ask: '先詢問我', custom: '自訂', off: '關閉' },
    accounts: {
      add: '新增帳號',
      addSite: '新增',
      apiHint: '比瀏覽器更快更可靠。Bot 會一步步帶你完成。',
      apiReady: 'API 已連接',
      apiSetup: '設定 API',
      apiTask: (site: string, skill: string) =>
        `幫我用 ${skill} 技能連接 ${site} 的官方 API。先檢查已經設定了什麼，再告訴我需要自己完成的具體步驟。不要在這個對話裡向我索取金鑰或密碼。`,
      hint: (name: string) =>
        `${name} 有自己的瀏覽器，只在你登入過的網站上保持登入。發佈、傳送、刪除或付款之前都會先問你。`,
      open: '開啟',
      openFailed: '無法開啟它的瀏覽器',
      pick: '它會使用哪些帳號？',
      removeHint: (name: string, site: string) =>
        `${name} 將不再在那裡工作。如果也要登出，請先開啟網站並登出。`,
      removeTitle: (site: string) =>
        `移除 ${site}？`,
      signIn: '登入',
      signedIn: '已登入',
      signedOut: '未登入',
      strict: '該網站限制自動瀏覽，請適度使用',
      unknown: '無法判斷是否已登入',
      website: '其他網站',
      websitePlaceholder: '其他網站，例如 example.com',
      cantTell: (site: string) =>
        `視窗已關閉。${site} 無法顯示登入狀態，請用一個小任務確認。`,
      closeFailed: '無法關閉視窗',
      done: '完成',
      notYet: (site: string) =>
        `${site} 還沒有登入。請再次點擊「登入」，等網站顯示你的個人資料。`,
      windowOpen: (site: null | string) =>
        site
          ? `請在剛開啟的視窗中登入 ${site}。看到自己的個人資料後，回到這裡點擊「完成」。`
          : '它的瀏覽器已在你的螢幕上開啟。用完後點擊「完成」，Bot 才能使用。',
      worked: (site: string) => `${site} 已登入，Bot 現在可以使用。`
    },
    addNote: '新增筆記',
    addRoutine: '新增例行任務',
    blank: '從空白開始',
    firstBot: 'Bot 為你處理持續性的工作。從下面選一個開始，任何內容都可以修改。',
    jobIdeas: '任務建議',
    jobs: {
      videoComments: {
        label: '回覆新留言',
        prompt:
          '找出我 YouTube 頻道上還沒有回覆的留言，為值得回覆的逐則起草回覆並全部給我看。得到我的同意後才發佈。垃圾留言另外列出。'
      },
      videoReview: {
        label: '回顧我的影片',
        prompt:
          '依觀看次數、觀看時間和新增訂閱者比較我最近 10 部 YouTube 影片。告訴我哪些有效、哪些無效，並給出兩個下一部影片的點子。'
      },
      videoFeed: {
        label: '訂閱頻道新內容',
        prompt:
          '列出我追蹤的 YouTube 頻道最近 7 天的新影片，依主題分組。選出最值得看的五部並說明原因。'
      },
      mentions: {
        label: '回覆提及',
        prompt:
          '查看我社群帳號上的新提及、回覆和留言，為值得回覆的逐則起草回覆，發佈前全部給我看。'
      },
      weekPosts: {
        label: '規劃一週的貼文',
        prompt:
          '看看我的社群帳號最近哪些內容表現好，為下週起草五則貼文並配合每個平台。把草稿給我看，不要發佈。'
      },
      paidPlans: {
        label: '我在為什麼付費？',
        prompt:
          '檢查我的帳號，列出每個付費訂閱或會員的價格、扣款週期和下次扣款時間。給出每月總額和看起來沒在用的項目。不要取消任何東西。'
      },
      missed: {
        label: '我錯過了什麼？',
        prompt:
          '查看我的帳號自上週以來的新內容，給我一份附連結的簡短摘要。'
      }
    },
    latest: '最新回報',
    live: {
      alt: (name: string, page: string) => `${name} 正在查看 ${page}`,
      takeOver: '接手',
      takeOverHint: '停止 Bot 並在你的螢幕上開啟此頁面'
    },
    model: '模型',
    modelDefault: '與新聊天相同',
    modelHint: '在 Bot 開始新對話時生效。',
    nextRun: (when: string) => `下次執行 ${when}`,
    noNotes: '還沒有筆記。',
    noReplies: '暫時沒有。在上面給它第一個任務吧。',
    notesFailed: '無法儲存筆記',
    notesHint: '這個 Bot 對自己工作的了解。它每次任務都會閱讀，並自行補充。',
    notesSaved: '筆記已儲存',
    notesUsed: (used: number, limit: number) => `${used} / ${limit} 個字元`,
    offHint: '只要有一項關閉，未列出的工具（例如已連接的伺服器）也會關閉。',
    paused: '已暫停',
    permissions: '它可以使用什麼',
    permissionsHint: '這些限制會強制執行，從下一次對話開始生效。',
    queueHint: '它正在忙，新任務會排隊等候。',
    removeRoutine: '移除這個例行任務？',
    routineFailed: '無法更新例行任務',
    routinePlaceholder: '檢查未處理的拉取請求，總結需要我處理的內容。',
    routineStarted: '例行任務已開始',
    routineWhat: '每次要做什麼？',
    routineWhen: '時間',
    routinesDraft:
      '排程執行需要發佈、傳送或付款時沒有人能核准，因此它會給你留下草稿。',
    routinesHint: '依排程執行的工作。每次執行都只帶著職責和筆記重新開始。',
    saved: 'Bot 已儲存',
    schedules: { daily: '每天 9:00', hourly: '每小時', weekdays: '工作日 9:00', weekly: '每週一 9:00' },
    stop: '停止',
    stopFailed: '無法停止 Bot',
    tabs: { accounts: '帳號', notes: '筆記', overview: '概覽', routines: '例行任務', settings: '設定' },
    taskHint: '在背景執行，完成或需要你時會通知你。',
    taskPlaceholder: (name: string) => `接下來讓 ${name} 做什麼？`,
    templates: {
      youtube: {
        name: 'YouTube 經理',
        role: '經營我的 YouTube 頻道：準備標題、說明和上傳，用我的口吻回覆留言，並回報影片表現。公開之前全部給我看。'
      },
      social: {
        name: '社群媒體經理',
        role: '打理我的社群帳號：為每個平台起草貼文，關注提及和留言，並告訴我什麼有效。每則貼文和回覆發出前都要給我看。'
      },
      subscriptions: {
        name: '訂閱管家',
        role: '留意我追蹤和付費的內容：摘要新影片和新貼文，並追蹤會員和訂閱的費用。絕不要自行購買、變更或取消。'
      },
      researcher: {
        name: '研究員',
        role: '在網路上調查問題。比較多個來源，為每個結論附上連結，最後給出簡短答案和仍不確定之處。'
      },
      reviewer: {
        name: '程式碼審查員',
        role: '審查我專案中的變更，尋找錯誤、安全問題和缺少的測試。依嚴重程度回報，附檔案和行號。絕不自行修改程式碼。'
      },
      writer: {
        name: '寫作助手',
        role: '用我的口吻起草和修改文字：貼文、文件和郵件。簡短直白。絕不發布或傳送，只交給我草稿。'
      },
      planner: {
        name: '每日規劃',
        role: '每次執行時查看我的未完成任務和最近聊天，提出今天最重要的三件事，以及每件事的第一步。'
      }
    }
  },
  brain: {
    aboutVault: '存放位置',
    brokenLinks: count => `有 ${count} 個連結指向不存在的筆記：`,
    capture: '儲存',
    captureFailed: '無法儲存你的筆記',
    capturePlaceholder: '記下一個想法、任務或事實',
    captured: '已儲存到大腦收件匣',
    changed: (path, when) => `${path}，變更於 ${when}`,
    checkAgain: '重新檢查',
    conflict: '你開始編輯後，磁碟上的這篇筆記已變更。你的內容尚未儲存。',
    createNote: '建立筆記',
    creating: '正在建立…',
    discard: '捨棄變更',
    edit: '編輯',
    emptyBody: '建立一篇筆記，或在上方儲存一個想法。',
    emptyTitle: '還沒有筆記',
    folder: '資料夾',
    folderHint: '一般的 Markdown 檔案。也可使用現有的 Obsidian 保存庫，你的檔案會保留。',
    health: '健康狀況',
    healthy: '所有資料夾都在，所有連結都有效。',
    improveBody: '整理收件匣、合併重複內容，並標記互相矛盾的筆記。',
    improveTitle: '整理筆記',
    keepMine: '保留我的版本',
    keepUpToDate: '保持最新',
    linkedFrom: '被引用於',
    loadFailed: '無法開啟大腦',
    missingFolders: folders => `缺少資料夾：${folders}`,
    newNote: '新增筆記',
    newNoteHint: '儲存後代理即可讀取。',
    noMatches: '沒有相符的筆記。',
    noProject: '請先在聊天中開啟一個專案。',
    noSuchNote: name => `還沒有名為「${name}」的筆記。`,
    noteName: '名稱',
    obsidianFailed: '無法開啟 Obsidian',
    openObsidian: '在 Obsidian 中開啟',
    openRules: '查看代理遵循的規則',
    runFailed: '無法從此視窗啟動工作階段',
    runNow: '立即執行',
    runsUseTokens: '每次執行都是一個一般的代理工作階段，會使用你的模型額度。',
    saveFailed: '無法儲存筆記',
    saved: '筆記已儲存',
    scheduleFailed: '無法變更排程',
    scheduleFor: title => `${title}的排程`,
    schedules: { custom: '自訂', daily: '每天 9:00', off: '僅在我要求時', weekly: '每週一 9:00' },
    search: '搜尋筆記',
    seeJob: '查看執行記錄並編輯工作',
    setupAction: '建立大腦',
    setupBody: '大腦是一個由互相連結的筆記組成的資料夾，記錄你的專案、決定和工作方式。代理開工前閱讀，完成後更新。',
    setupFailed: '無法建立大腦',
    setupTitle: '給代理一份你也能讀的記憶',
    subtitle: '代理工作前閱讀、完成後更新的筆記。',
    syncBody: project => `讀取專案中的變更並更新筆記。專案：${project}`,
    syncTitle: '從專案中學習',
    tabAutomation: '自動化',
    tabNotes: '筆記',
    toSort: count => `${count} 則待整理`,
    unsaved: '未儲存的變更',
    useTheirs: '載入新版本'
  },
  confirmations: {
    clearCredential: (key: string) => `清除 ${key}？`,
    clearCredentialBody: (name: string) => `重新輸入前，${name} 將中斷連線。`,
    discard: '捨棄變更',
    discardBody: '對此檔案的修改尚未儲存。',
    discardTitle: (name: string) => `關閉 ${name}？`,
    removeServer: (name: string) => `移除 ${name}？`,
    removeServerBody: '其工具和設定將從此設定檔中移除。'
  },
  inbox: {
    allow: '允許一次',
    answerFailed: '無法傳送你的回答',
    answerInSession: '正在等待密碼、金鑰或回答。請開啟工作階段提供。',
    emptyBody: '核准、提問和已完成的工作會顯示在這裡。',
    emptyTitle: '沒有等待你處理的事項',
    enterPassword: '輸入密碼',
    enterSecret: (name: string) => `輸入 ${name}`,
    failedJobs: '失敗的工作',
    finished: '已完成',
    markRead: '全部標為已讀',
    needsYou: '需要你處理',
    open: '開啟工作階段',
    running: '執行中',
    send: '傳送回答',
    subtitle: '來自所有工作階段、Bot 和工作的核准、提問和失敗。在這裡回答，工作就會繼續。',
    wantsToRun: '想要執行一個命令'
  },
  sessionDetails: {
    branch: '分支',
    changes: '變更',
    changesEmpty: '沒有未提交的變更。',
    context: '上下文',
    environment: '環境',
    folder: '資料夾',
    model: '模型',
    noRepo: '此資料夾不是 Git 儲存庫。',
    progress: '進度',
    progressEmpty: '代理擬定計畫後會顯示在這裡。',
    review: '檢視變更',
    reviewAll: count => `檢視全部 ${count} 個檔案`,
    running: '執行中',
    runningEmpty: '沒有子代理或背景命令。',
    stepsDone: (done, total) => `${done} / ${total}`,
    title: '工作階段詳細資料'
  }
}

const ar: WorkspacePageStrings = {
  board: {
    addComment: 'أضف تعليقًا',
    archive: 'أرشفة',
    archiveHint: 'ستغادر اللوحة مع الاحتفاظ بسجلها.',
    archiveTitle: title => `أرشفة «${title}»؟`,
    assignee: 'مُسندة إلى',
    columns: {
      blocked: 'متوقفة',
      done: 'منجزة',
      ready: 'جاهزة',
      review: 'قيد المراجعة',
      running: 'قيد التشغيل',
      scheduled: 'مجدولة',
      todo: 'للتنفيذ',
      triage: 'للفرز'
    },
    comment: 'تعليق',
    comments: 'التعليقات',
    continueInChat: 'المتابعة في المحادثة',
    continuePrompt: (id, task) => `لنتابع مهمة اللوحة ${id}:\n\n${task}`,
    create: 'إنشاء مهمة',
    details: 'التفاصيل',
    emptyBody: 'أضف مهمة وأسندها إلى ملف شخصي، وستبدأ وحدها عندما تصبح جاهزة.',
    emptyTitle: 'لا توجد مهام بعد',
    loadFailed: 'تعذّر تحميل اللوحة',
    loading: 'جارٍ تحميل المهمة…',
    moveFailed: 'تعذّر نقل المهمة',
    newTask: 'مهمة جديدة',
    newTaskHint: 'المهمة المُسندة تبدأ وحدها. اتركها بلا إسناد للتخطيط أولًا.',
    optional: '(اختياري)',
    result: 'النتيجة',
    saveFailed: 'تعذّر حفظ المهمة',
    status: 'الحالة',
    subtitle: 'مهام تتولاها الملفات الشخصية والبوتات وحدها. افتح بطاقة لمتابعتها في المحادثة.',
    title: 'المهمة',
    unassigned: 'لا أحد',
    unavailableBody: 'إضافة kanban معطّلة، أو أن هذه الخلفية أقدم من أن تدعمها.',
    unavailableTitle: 'اللوحة غير متاحة'
  },
  botDesk: {
    access: { allow: 'مسموح', ask: 'اسألني أولًا', custom: 'مخصص', off: 'متوقف' },
    accounts: {
      add: 'إضافة حسابات',
      addSite: 'إضافة',
      apiHint: 'أسرع وأكثر موثوقية من المتصفح. سيرشدك البوت خطوة بخطوة.',
      apiReady: 'واجهة API متصلة',
      apiSetup: 'إعداد API',
      apiTask: (site: string, skill: string) =>
        `ساعدني في ربط واجهة API الرسمية لـ ${site} باستخدام مهارة ${skill}. تحقق مما تم إعداده، ثم أخبرني بالخطوات الدقيقة التي عليّ تنفيذها بنفسي. لا تطلب مني مفتاحًا أو كلمة مرور في هذه المحادثة.`,
      hint: (name: string) =>
        `لدى ${name} متصفح خاص به، ولا يكون مسجلًا إلا حيث تسجل له الدخول. يسألك قبل أن ينشر أو يرسل أو يحذف أو يدفع.`,
      open: 'فتح',
      openFailed: 'تعذر فتح متصفحه',
      pick: 'ما الحسابات التي سيستخدمها؟',
      removeHint: (name: string, site: string) =>
        `سيتوقف ${name} عن العمل هناك. لتسجيل خروجه أيضًا، افتح الموقع أولًا وسجّل الخروج.`,
      removeTitle: (site: string) =>
        `إزالة ${site}؟`,
      signIn: 'تسجيل الدخول',
      signedIn: 'تم تسجيل الدخول',
      signedOut: 'لم يتم تسجيل الدخول',
      strict: 'يقيّد التصفح الآلي، فاجعل العمل خفيفًا',
      unknown: 'لا يمكن معرفة حالة تسجيل الدخول',
      website: 'موقع آخر',
      websitePlaceholder: 'موقع آخر، مثل example.com',
      cantTell: (site: string) =>
        `أُغلقت النافذة. لا يوضح ${site} حالة تسجيل الدخول، فتحقق بمهمة صغيرة.`,
      closeFailed: 'تعذر إغلاق النافذة',
      done: 'تم',
      notYet: (site: string) =>
        `لم يتم تسجيل الدخول إلى ${site} بعد. اضغط تسجيل الدخول مجددًا وانتظر حتى يظهر ملفك الشخصي.`,
      windowOpen: (site: null | string) =>
        site
          ? `سجّل الدخول إلى ${site} في النافذة التي فُتحت الآن. عندما يظهر ملفك الشخصي، عد إلى هنا واضغط تم.`
          : 'متصفحه مفتوح على شاشتك. اضغط تم عند الانتهاء ليتمكن البوت من استخدامه.',
      worked: (site: string) => `تم تسجيل الدخول إلى ${site}. يمكن للبوت استخدامه الآن.`
    },
    addNote: 'إضافة ملاحظة',
    addRoutine: 'إضافة مهمة دورية',
    blank: 'ابدأ من الصفر',
    firstBot: 'تتولى البوتات أعمالك المستمرة. ابدأ بواحد من هؤلاء وغيّر ما تشاء.',
    jobIdeas: 'أفكار للمهام',
    jobs: {
      videoComments: {
        label: 'الرد على التعليقات الجديدة',
        prompt:
          'ابحث عن التعليقات التي لم يُرد عليها في قناتي على YouTube. اكتب مسودة رد لكل تعليق يستحق الرد واعرضها كلها عليّ. لا تنشرها إلا بعد موافقتي. اذكر الرسائل المزعجة على حدة.'
      },
      videoReview: {
        label: 'مراجعة فيديوهاتي',
        prompt:
          'قارن آخر 10 فيديوهات لي على YouTube من حيث المشاهدات ووقت المشاهدة والمشتركين الجدد. أخبرني بما نجح وما لم ينجح، وبفكرتين للفيديو القادم.'
      },
      videoFeed: {
        label: 'جديد اشتراكاتي',
        prompt:
          'اعرض الفيديوهات الجديدة من قنوات YouTube التي أتابعها خلال آخر 7 أيام مجمعة حسب الموضوع. اختر الخمسة الأجدر بالمشاهدة واذكر السبب.'
      },
      mentions: {
        label: 'الرد على الإشارات',
        prompt:
          'تحقق من الإشارات والردود والتعليقات الجديدة في حساباتي الاجتماعية. اكتب مسودة لكل ما يستحق الرد واعرضها كلها عليّ قبل النشر.'
      },
      weekPosts: {
        label: 'تخطيط منشورات الأسبوع',
        prompt:
          'انظر إلى ما حقق نتائج جيدة في حساباتي مؤخرًا واكتب خمسة منشورات للأسبوع القادم مناسبة لكل شبكة. اعرض عليّ المسودات ولا تنشر شيئًا.'
      },
      paidPlans: {
        label: 'ما الذي أدفع مقابله؟',
        prompt:
          'راجع حساباتي واذكر كل اشتراك أو عضوية مدفوعة مع السعر وتكرار الدفع وموعد الخصم التالي. أعطني المجموع الشهري وما يبدو غير مستخدم. لا تلغِ شيئًا.'
      },
      missed: {
        label: 'ما الذي فاتني؟',
        prompt:
          'تحقق من الجديد في حساباتي منذ الأسبوع الماضي وأعطني ملخصًا قصيرًا مع الروابط.'
      }
    },
    latest: 'أحدث التقارير',
    live: {
      alt: (name: string, page: string) => `${name} يتصفح ${page}`,
      takeOver: 'تولَّ الأمر',
      takeOverHint: 'يوقف البوت ويفتح هذه الصفحة على شاشتك'
    },
    model: 'النموذج',
    modelDefault: 'كما في المحادثات الجديدة',
    modelHint: 'يسري عندما يبدأ البوت محادثة جديدة.',
    nextRun: (when: string) => `التشغيل التالي ${when}`,
    noNotes: 'لا ملاحظات بعد.',
    noReplies: 'لا شيء بعد. أعطه أول مهمة في الأعلى.',
    notesFailed: 'تعذّر حفظ الملاحظات',
    notesHint: 'ما تعلمه هذا البوت عن عمله. يقرأ هذه الملاحظات في كل مهمة ويضيف إليها.',
    notesSaved: 'حُفظت الملاحظات',
    notesUsed: (used: number, limit: number) => `${used} من ${limit} حرفًا`,
    offHint: 'عند إيقاف أي عنصر تتوقف أيضًا الأدوات غير المدرجة هنا، مثل الخوادم المتصلة.',
    paused: 'متوقفة مؤقتًا',
    permissions: 'ما يمكنه استخدامه',
    permissionsHint: 'هذه القيود مفروضة فعليًا، وتسري من محادثته التالية.',
    queueHint: 'إنه مشغول، لذا تنتظر المهمة الجديدة دورها.',
    removeRoutine: 'إزالة هذه المهمة الدورية؟',
    routineFailed: 'تعذّر تحديث المهمة الدورية',
    routinePlaceholder: 'راجع طلبات السحب المفتوحة ولخّص ما يحتاج إليّ.',
    routineStarted: 'بدأت المهمة الدورية',
    routineWhat: 'ماذا يفعل في كل مرة؟',
    routineWhen: 'الموعد',
    routinesDraft:
      'عندما تحتاج مهمة مجدولة إلى النشر أو الإرسال أو الدفع فلا أحد موجود للموافقة، لذلك تترك لك مسودة.',
    routinesHint: 'عمل ينفذه وفق جدول. يبدأ كل تشغيل من جديد بوظيفته وملاحظاته.',
    saved: 'حُفظ البوت',
    schedules: { daily: 'كل يوم 9:00', hourly: 'كل ساعة', weekdays: 'أيام العمل 9:00', weekly: 'كل اثنين 9:00' },
    stop: 'إيقاف',
    stopFailed: 'تعذّر إيقاف البوت',
    tabs: { accounts: 'الحسابات', notes: 'ملاحظات', overview: 'نظرة عامة', routines: 'المهام الدورية', settings: 'الإعدادات' },
    taskHint: 'يعمل في الخلفية، وستُبلَّغ عند انتهائه أو حاجته إليك.',
    taskPlaceholder: (name: string) => `ما المهمة التالية لـ ${name}؟`,
    templates: {
      youtube: {
        name: 'مدير YouTube',
        role: 'أدر قناتي على YouTube: جهّز العناوين والأوصاف والرفع، ورد على التعليقات بأسلوبي، وأبلغني بأداء الفيديوهات. اعرض عليّ كل شيء قبل أن يصبح عامًا.'
      },
      social: {
        name: 'مدير التواصل الاجتماعي',
        role: 'اعتنِ بحساباتي الاجتماعية: اكتب مسودات لكل شبكة، وتابع الإشارات والتعليقات، وأخبرني بما ينجح. اعرض عليّ كل منشور ورد قبل نشره.'
      },
      subscriptions: {
        name: 'متابع الاشتراكات',
        role: 'تابع ما أتابعه وما أدفع مقابله: لخّص الفيديوهات والمنشورات الجديدة وتتبع تكلفة اشتراكاتي. لا تشترِ أو تغيّر أو تلغِ أي شيء بنفسك.'
      },
      researcher: {
        name: 'باحث',
        role: 'ابحث عن الأسئلة في الويب. قارن عدة مصادر، وأرفق رابطًا لكل معلومة، واختم بإجابة قصيرة وما يزال غير مؤكد.'
      },
      reviewer: {
        name: 'مراجع الشيفرة',
        role: 'راجع تغييرات مشاريعي بحثًا عن الأخطاء والثغرات والاختبارات الناقصة. رتّب النتائج حسب الخطورة مع الملف والسطر. لا تعدّل الشيفرة أبدًا.'
      },
      writer: {
        name: 'كاتب',
        role: 'اكتب وحرّر النصوص بأسلوبي: منشورات ومستندات ورسائل. باختصار ووضوح. لا تنشر ولا ترسل شيئًا، بل سلّمني المسودة.'
      },
      planner: {
        name: 'مخطط يومي',
        role: 'في كل تشغيل، انظر إلى مهامي المفتوحة ومحادثاتي الأخيرة واقترح أهم ثلاثة أمور اليوم مع الخطوة الأولى لكل منها.'
      }
    }
  },
  brain: {
    aboutVault: 'مكان الحفظ',
    brokenLinks: count => `${count} من الروابط تشير إلى ملاحظات غير موجودة:`,
    capture: 'حفظ',
    captureFailed: 'تعذّر حفظ ملاحظتك',
    capturePlaceholder: 'دوّن فكرة أو مهمة أو معلومة',
    captured: 'حُفظت في صندوق وارد الدماغ',
    changed: (path, when) => `${path}، آخر تغيير ${when}`,
    checkAgain: 'إعادة الفحص',
    conflict: 'تغيّرت هذه الملاحظة على القرص بعد أن بدأت التحرير. لم يُحفظ نصك بعد.',
    createNote: 'إنشاء ملاحظة',
    creating: 'جارٍ الإنشاء…',
    discard: 'تجاهل التغييرات',
    edit: 'تحرير',
    emptyBody: 'أنشئ ملاحظة أو احفظ فكرة في الأعلى.',
    emptyTitle: 'لا توجد ملاحظات بعد',
    folder: 'المجلد',
    folderHint: 'ملفات Markdown عادية. يمكنك استخدام مخزن Obsidian موجود، وتبقى ملفاتك كما هي.',
    health: 'السلامة',
    healthy: 'كل المجلدات موجودة وكل الروابط تعمل.',
    improveBody: 'يفرز الوارد، ويدمج المكرر، ويعلّم الملاحظات المتناقضة.',
    improveTitle: 'ترتيب الملاحظات',
    keepMine: 'الاحتفاظ بنسختي',
    keepUpToDate: 'إبقاؤه محدّثًا',
    linkedFrom: 'مرتبطة من',
    loadFailed: 'تعذّر فتح الدماغ',
    missingFolders: folders => `مجلدات مفقودة: ${folders}`,
    newNote: 'ملاحظة جديدة',
    newNoteHint: 'يمكن للوكلاء قراءتها فور حفظها.',
    noMatches: 'لا توجد ملاحظات مطابقة.',
    noProject: 'افتح مشروعًا في المحادثة أولًا.',
    noSuchNote: name => `لا توجد ملاحظة باسم «${name}» بعد.`,
    noteName: 'الاسم',
    obsidianFailed: 'تعذّر فتح Obsidian',
    openObsidian: 'فتح في Obsidian',
    openRules: 'قراءة القواعد التي يتبعها الوكلاء',
    runFailed: 'تعذّر بدء جلسة من هذه النافذة',
    runNow: 'تشغيل الآن',
    runsUseTokens: 'كل تشغيل هو جلسة وكيل عادية ويستهلك من حصة نموذجك.',
    saveFailed: 'تعذّر حفظ الملاحظة',
    saved: 'حُفظت الملاحظة',
    scheduleFailed: 'تعذّر تغيير الجدول',
    scheduleFor: title => `جدول ${title}`,
    schedules: { custom: 'مخصص', daily: 'كل يوم 9:00', off: 'عند الطلب فقط', weekly: 'كل اثنين 9:00' },
    search: 'البحث في الملاحظات',
    seeJob: 'عرض عمليات التشغيل وتحرير المهمة',
    setupAction: 'إنشاء الدماغ',
    setupBody:
      'الدماغ مجلد من الملاحظات المترابطة عن مشاريعك وقراراتك وأساليب عملك. يقرؤه الوكلاء قبل البدء ويحدّثونه عند الانتهاء.',
    setupFailed: 'تعذّر إنشاء الدماغ',
    setupTitle: 'امنح وكلاءك ذاكرة يمكنك قراءتها',
    subtitle: 'ملاحظات يقرؤها وكلاؤك قبل العمل ويحدّثونها عند الانتهاء.',
    syncBody: project => `يقرأ ما تغيّر في المشروع ويحدّث ملاحظاته. المشروع: ${project}`,
    syncTitle: 'التعلّم من المشروع',
    tabAutomation: 'الأتمتة',
    tabNotes: 'الملاحظات',
    toSort: count => `${count} للفرز`,
    unsaved: 'تغييرات غير محفوظة',
    useTheirs: 'تحميل النسخة الجديدة'
  },
  confirmations: {
    clearCredential: (key: string) => `مسح ${key}؟`,
    clearCredentialBody: (name: string) => `سينقطع اتصال ${name} حتى تدخله مجددًا.`,
    discard: 'تجاهل التغييرات',
    discardBody: 'لم تُحفظ تعديلاتك على هذا الملف.',
    discardTitle: (name: string) => `إغلاق ${name}؟`,
    removeServer: (name: string) => `إزالة ${name}؟`,
    removeServerBody: 'ستُزال أدواته وإعداداته من هذا الملف الشخصي.'
  },
  inbox: {
    allow: 'السماح مرة واحدة',
    answerFailed: 'تعذّر إرسال إجابتك',
    answerInSession: 'بانتظار كلمة مرور أو مفتاح أو إجابة. افتح الجلسة لتقديمها.',
    emptyBody: 'تظهر هنا الموافقات والأسئلة والأعمال المنتهية.',
    emptyTitle: 'لا شيء ينتظرك',
    enterPassword: 'إدخال كلمة المرور',
    enterSecret: (name: string) => `إدخال ${name}`,
    failedJobs: 'مهام فاشلة',
    finished: 'منتهية',
    markRead: 'تعليم الكل كمقروء',
    needsYou: 'تحتاج إليك',
    open: 'فتح الجلسة',
    running: 'قيد التشغيل',
    send: 'إرسال الإجابة',
    subtitle: 'موافقات وأسئلة وإخفاقات من كل جلسة وبوت ومهمة. أجب هنا ليستمر العمل.',
    wantsToRun: 'يريد تشغيل أمر'
  },
  sessionDetails: {
    branch: 'الفرع',
    changes: 'التغييرات',
    changesEmpty: 'لا توجد تغييرات غير مثبتة.',
    context: 'السياق',
    environment: 'البيئة',
    folder: 'المجلد',
    model: 'النموذج',
    noRepo: 'هذا المجلد ليس مستودع Git.',
    progress: 'التقدم',
    progressEmpty: 'تظهر الخطة هنا عندما يضعها الوكيل.',
    review: 'مراجعة التغييرات',
    reviewAll: count => `مراجعة كل الملفات (${count})`,
    running: 'قيد التشغيل',
    runningEmpty: 'لا وكلاء فرعيين ولا أوامر في الخلفية.',
    stepsDone: (done, total) => `${done} من ${total}`,
    title: 'تفاصيل الجلسة'
  }
}

export const workspacePages: Record<Locale, WorkspacePageStrings> = { ar, en, ja, pt, zh, 'zh-hant': zhHant }
