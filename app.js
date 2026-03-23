/* =====================================================
   PRECIFICAJUR — app.js
   Toda a lógica de negócio da ferramenta de precificação
   ===================================================== */

'use strict';

// ─── ESTADO GLOBAL ────────────────────────────────────────
const state = {
  colaboradores: [],   // { id, nome, cargo, remuneracao, horas, custoHora, aliquota }
  custoFixo: 0,
  impostoEscritorio: 10,
  margemPadrao: 100,
  classificador: {},   // { q0: val, q1: val, ... }
};

// ─── FIREBASE SINCIONIZAÇÃO ───────────────────────────────
let currentUserUid = null;
let saveTimeout = null;

function scheduleSave() {
  if (!currentUserUid || !window.FirebaseAuth) return;
  clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => {
    window.FirebaseAuth.saveData(currentUserUid, state)
      .catch(e => console.error("Error saving to Firestore:", e));
  }, 1500); // 1.5s debounce
}

window.handleAuthStateChange = async (user) => {
  const authModal = document.getElementById('authModal');
  const authHeaderInfo = document.getElementById('authHeaderInfo');
  const authError = document.getElementById('authError');
  if(authError) authError.style.display = 'none';

  if (user) {
    currentUserUid = user.uid;
    document.getElementById('userEmailDisplay').textContent = user.email;
    if(authModal) authModal.style.display = 'none';
    if(authHeaderInfo) authHeaderInfo.style.display = 'flex';
    
    // Load data from Firestore
    try {
      if (window.FirebaseAuth) {
        const savedState = await window.FirebaseAuth.loadData(user.uid);
        if (savedState) {
          if (savedState.colaboradores) state.colaboradores = savedState.colaboradores;
          if (savedState.custoFixo !== undefined) {
            state.custoFixo = savedState.custoFixo;
            const cfEl = document.getElementById('custoFixo');
            if (cfEl) cfEl.value = fmt(savedState.custoFixo);
          }
          if (savedState.impostoEscritorio !== undefined) {
             state.impostoEscritorio = savedState.impostoEscritorio;
             document.getElementById('impostoEscritorio').value = savedState.impostoEscritorio;
          }
          if (savedState.margemPadrao !== undefined) {
             state.margemPadrao = savedState.margemPadrao;
             document.getElementById('margemPadrao').value = savedState.margemPadrao;
             // Update the visually selected margin button
             document.querySelectorAll('.margin-btn').forEach(b => {
                b.classList.remove('active');
                if(parseInt(b.textContent) === savedState.margemPadrao) b.classList.add('active');
             });
          }
          if (savedState.classificador) {
             state.classificador = savedState.classificador;
             // restore visual buttons for classifier
             setTimeout(() => {
                for (let qId in state.classificador) {
                  const val = state.classificador[qId];
                  document.querySelectorAll(`[data-q="${qId}"]`).forEach(b => {
                    if (parseInt(b.dataset.val) === val) b.classList.add('selected');
                  });
                }
             }, 100);
          }
        }
      }
    } catch (e) {
      console.error("Erro ao carregar dados:", e);
    }
    
    renderColaboradores();
    atualizarResultadoClassificador();
    recalcular();
  } else {
    // Logged out
    currentUserUid = null;
    if(authModal) authModal.style.display = 'flex';
    if(authHeaderInfo) authHeaderInfo.style.display = 'none';
    document.getElementById('userEmailDisplay').textContent = '';
    
    // reset state
    state.colaboradores = [];
    state.custoFixo = 0;
    state.classificador = {};
    document.getElementById('custoFixo').value = '';
    document.querySelectorAll('.opcao-btn').forEach(b => b.classList.remove('selected'));
    
    renderColaboradores();
    recalcular();
  }
};

window.submitLogin = async () => {
  const email = document.getElementById('authEmail').value;
  const pass = document.getElementById('authPassword').value;
  const err = document.getElementById('authError');
  try {
    const btn = document.getElementById('btnLoginBtn');
    btn.textContent = 'Carregando...';
    btn.disabled = true;
    await window.FirebaseAuth.login(email, pass);
    btn.textContent = 'Entrar no Sistema';
    btn.disabled = false;
  } catch (e) {
    err.textContent = 'Erro de login. Verifique e-mail e senha.';
    err.style.display = 'block';
    document.getElementById('btnLoginBtn').textContent = 'Entrar no Sistema';
    document.getElementById('btnLoginBtn').disabled = false;
  }
};

window.submitRegister = async () => {
  const email = document.getElementById('authEmail').value;
  const pass = document.getElementById('authPassword').value;
  const err = document.getElementById('authError');
  try {
    const btn = document.getElementById('btnRegisterBtn');
    btn.textContent = 'Criando...';
    btn.disabled = true;
    await window.FirebaseAuth.register(email, pass);
    btn.textContent = 'Criar Nova Conta';
    btn.disabled = false;
  } catch (e) {
    let code = e.code;
    if (code === 'auth/weak-password') err.textContent = 'A senha deve ter pelo menos 6 caracteres.';
    else if (code === 'auth/email-already-in-use') err.textContent = 'Este e-mail já está em uso.';
    else err.textContent = 'Erro ao criar conta. Tente novamente.';
    err.style.display = 'block';
    document.getElementById('btnRegisterBtn').textContent = 'Criar Nova Conta';
    document.getElementById('btnRegisterBtn').disabled = false;
  }
};

window.submitGoogleLogin = async () => {
  const err = document.getElementById('authError');
  const btn = document.getElementById('btnGoogleBtn');
  const ori = btn ? btn.innerHTML : '';
  try {
    if(btn) {
      btn.textContent = 'Carregando...';
      btn.disabled = true;
    }
    await window.FirebaseAuth.loginWithGoogle();
    if(btn) {
      btn.innerHTML = ori;
      btn.disabled = false;
    }
  } catch (e) {
    console.error(e);
    if(err) {
      err.textContent = `Erro do Google: ${e.message || e.code || 'Falha desconhecida'}`;
      err.style.display = 'block';
    }
    if(btn) {
      btn.innerHTML = ori;
      btn.disabled = false;
    }
  }
};

window.submitLogout = async () => {
  await window.FirebaseAuth.logout();
};


// ─── UTILITÁRIOS ─────────────────────────────────────────
const fmt = (v) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const pct = (v) => `${parseFloat(v).toFixed(2)}%`;

const unmaskMoeda = (val) => {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  const numLimpo = val.replace(/\D/g, '');
  return numLimpo ? parseFloat(numLimpo) / 100 : 0;
};

function aplicarMask(e) {
  let valor = e.target.value.replace(/\D/g, '');
  if (valor === '') {
    e.target.value = '';
    return;
  }
  valor = (parseFloat(valor) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  e.target.value = valor;
}

const num = (id) => {
  const el = document.getElementById(id);
  if (!el) return 0;
  if (el.classList.contains('mask-moeda')) {
    return unmaskMoeda(el.value);
  }
  return parseFloat(el.value) || 0;
};

let _nextId = 1;
const uid = () => _nextId++;

// ─── TABS ────────────────────────────────────────────────
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
  });
});

// ─── MARGEM PADRÃO ───────────────────────────────────────
function setMargem(btn, valor) {
  document.querySelectorAll('.margin-btn').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('margemCustom').value = '';
  state.margemPadrao = valor;
  document.getElementById('margemPadrao').value = valor;
  recalcular();
}

function setMargemCustom(valor) {
  const v = parseFloat(valor);
  if (!isNaN(v) && v >= 0) {
    document.querySelectorAll('.margin-btn').forEach((b) => b.classList.remove('active'));
    state.margemPadrao = v;
    document.getElementById('margemPadrao').value = v;
    recalcular();
  }
}

// ─── COLABORADORES ────────────────────────────────────────
function addColaborador() {
  const id = uid();
  state.colaboradores.push({
    id,
    nome: '',
    cargo: 'Advogado',
    remuneracao: 0,
    horas: 0,
    custoHora: 0,
    aliquota: state.impostoEscritorio || 10,
  });
  renderColaboradores();
  recalcular();
}

function removeColaborador(id) {
  state.colaboradores = state.colaboradores.filter((c) => c.id !== id);
  renderColaboradores();
  recalcular();
}

function updateColaborador(id, campo, valor) {
  const col = state.colaboradores.find((c) => c.id === id);
  if (!col) return;

  if (campo === 'remuneracao') {
    col.remuneracao = unmaskMoeda(valor);
    col.custoHora = col.horas > 0 ? col.remuneracao / col.horas : 0;
  } else if (campo === 'horas') {
    col.horas = parseFloat(valor) || 0;
    col.custoHora = col.horas > 0 ? col.remuneracao / col.horas : 0;
  } else if (campo === 'aliquota') {
    col.aliquota = parseFloat(valor) || 0;
  } else {
    col[campo] = valor;
  }
  // Atualiza cell de custo/hora na linha
  const cell = document.getElementById(`custoHora_${id}`);
  if (cell) cell.textContent = fmt(col.custoHora);
  recalcular();
}

function renderColaboradores() {
  const tbody = document.getElementById('bodyColaboradores');
  tbody.innerHTML = '';

  if (state.colaboradores.length === 0) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="6">Nenhum colaborador cadastrado. Clique em "+ Adicionar" para começar.</td></tr>`;
    return;
  }

  state.colaboradores.forEach((col) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input type="text" placeholder="Nome completo" value="${col.nome}"
            onchange="updateColaborador(${col.id}, 'nome', this.value)" style="min-width:160px"/></td>
      <td>
        <select onchange="updateColaborador(${col.id}, 'cargo', this.value)">
          <option value="Sócio" ${col.cargo === 'Sócio' ? 'selected' : ''}>Sócio</option>
          <option value="Advogado" ${col.cargo === 'Advogado' ? 'selected' : ''}>Advogado</option>
          <option value="Estagiário" ${col.cargo === 'Estagiário' ? 'selected' : ''}>Estagiário</option>
          <option value="Outro" ${col.cargo === 'Outro' ? 'selected' : ''}>Outro</option>
        </select>
      </td>
      <td><input type="text" inputmode="numeric" class="mask-moeda" placeholder="Ex: R$ 0,00" value="${col.remuneracao ? fmt(col.remuneracao) : ''}"
            oninput="aplicarMask(event); updateColaborador(${col.id}, 'remuneracao', this.value)" /></td>
      <td><input type="number" placeholder="0" min="0" step="1" value="${col.horas || ''}"
            oninput="updateColaborador(${col.id}, 'horas', this.value)" /></td>
      <td id="custoHora_${col.id}" class="col-destaque">${fmt(col.custoHora)}</td>
      <td><button class="btn-danger" onclick="removeColaborador(${col.id})">Remover</button></td>
    `;
    tbody.appendChild(tr);
  });
}

// ─── RECALCULAR (MOTOR PRINCIPAL) ─────────────────────────
function recalcular() {
  // Coleta dados do escritório
  state.custoFixo = num('custoFixo');
  state.impostoEscritorio = num('impostoEscritorio');
  state.margemPadrao = parseFloat(document.getElementById('margemPadrao')?.value) || 100;

  // Totais dos colaboradores
  let totalRemuneracao = 0;
  let totalHoras = 0;
  state.colaboradores.forEach((col) => {
    totalRemuneracao += col.remuneracao;
    totalHoras += col.horas;
  });

  const mediaHora = totalHoras > 0 ? totalRemuneracao / totalHoras : 0;
  const custoFixoPorHora = totalHoras > 0 ? state.custoFixo / totalHoras : 0;

  // Atualiza campos da tela
  document.getElementById('totalRemuneracao').textContent = fmt(totalRemuneracao);
  document.getElementById('totalHoras').textContent = `${totalHoras} h`;
  document.getElementById('mediaHora').textContent = fmt(mediaHora);
  document.getElementById('horasTotais').value = totalHoras;
  const cfphInput = document.getElementById('custoFixoPorHora');
  if (cfphInput) cfphInput.value = fmt(custoFixoPorHora);

  // Renderiza tabelas
  renderTabelaPrecificacao(custoFixoPorHora);
  renderTabelaComparativo(custoFixoPorHora);
  renderTabelaReceita(custoFixoPorHora);
  renderTabelaNiveis(custoFixoPorHora);
  atualizarSelectProposta();

  // Sincroniza custo fixo para Aba 3 e recalcula repasse
  const r3cf = document.getElementById('r3CustoFixo');
  if (r3cf) r3cf.value = fmt(state.custoFixo);
  calcularCustoProcesso();

  scheduleSave();
}

// ─── TABELA DE PRECIFICAÇÃO ───────────────────────────────
function calcularPrecoIdeal(col, custoFixoPorHora, margem) {
  // Base = custo médio da hora + custo fixo por hora
  const base = col.custoHora + custoFixoPorHora;
  // Impostos sobre a base
  const aliquota = col.aliquota / 100;
  const comImposto = base / (1 - aliquota);  // impostos por dentro (sobre receita)
  // Margem de lucro
  const precoFinal = comImposto * (1 + margem / 100);
  return { base, comImposto, precoFinal };
}

function renderTabelaPrecificacao(custoFixoPorHora) {
  const tbody = document.getElementById('bodyPrecificacao');
  tbody.innerHTML = '';
  const margem = state.margemPadrao;

  if (state.colaboradores.length === 0) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="7">Cadastre colaboradores na seção acima para ver a precificação.</td></tr>`;
    return;
  }

  state.colaboradores.forEach((col) => {
    const nome = col.nome || '(sem nome)';
    const { comImposto, precoFinal } = calcularPrecoIdeal(col, custoFixoPorHora, margem);

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${nome}</strong><br><small style="color:var(--text-muted)">${col.cargo}</small></td>
      <td>${fmt(col.custoHora)}</td>
      <td>${fmt(custoFixoPorHora)}</td>
      <td>
        <input type="number" min="0" max="100" step="0.01" value="${col.aliquota}"
          style="width:80px"
          oninput="updateColaborador(${col.id}, 'aliquota', this.value)" /> %
      </td>
      <td>${fmt(comImposto)}</td>
      <td>${margem}%</td>
      <td class="col-destaque">${fmt(precoFinal)}</td>
    `;
    tbody.appendChild(tr);
  });
}

// ─── TABELA COMPARATIVO ────────────────────────────────────
function renderTabelaComparativo(custoFixoPorHora) {
  const tbody = document.getElementById('bodyComparativo');
  tbody.innerHTML = '';
  const margem = state.margemPadrao;

  if (state.colaboradores.length === 0) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="5">—</td></tr>`;
    return;
  }

  state.colaboradores.forEach((col) => {
    const nome = col.nome || '(sem nome)';
    const { comImposto, precoFinal } = calcularPrecoIdeal(col, custoFixoPorHora, margem);
    const diferenca = precoFinal - comImposto;
    const mult = comImposto > 0 ? (precoFinal / comImposto).toFixed(2) : '—';

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${nome}</strong></td>
      <td style="color:var(--warning)">${fmt(comImposto)}</td>
      <td class="col-destaque">${fmt(precoFinal)}</td>
      <td style="color:var(--success)">+ ${fmt(diferenca)}</td>
      <td style="color:var(--accent)">${mult}×</td>
    `;
    tbody.appendChild(tr);
  });
}

// ─── TABELA RECEITA POTENCIAL ─────────────────────────────
function renderTabelaReceita(custoFixoPorHora) {
  const tbody = document.getElementById('bodyReceita');
  tbody.innerHTML = '';
  const margem = state.margemPadrao;
  let totalPotencial = 0;

  if (state.colaboradores.length === 0) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="4">—</td></tr>`;
    document.getElementById('potencialTotal').innerHTML = '<strong>R$ 0,00</strong>';
    return;
  }

  state.colaboradores.forEach((col) => {
    const nome = col.nome || '(sem nome)';
    const { precoFinal } = calcularPrecoIdeal(col, custoFixoPorHora, margem);
    const potencial = col.horas * precoFinal;
    totalPotencial += potencial;

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${nome}</strong></td>
      <td>${col.horas} h</td>
      <td>${fmt(precoFinal)}</td>
      <td class="col-destaque">${fmt(potencial)}</td>
    `;
    tbody.appendChild(tr);
  });

  document.getElementById('potencialTotal').innerHTML = `<strong>${fmt(totalPotencial)}</strong>`;
}

// ─── ABA 2: TABELA DE NÍVEIS ──────────────────────────────
const NIVEIS = [
  { num: 1, pct: 30, label: '30%', cls: 'nivel-1-col' },
  { num: 2, pct: 80, label: '80%', cls: 'nivel-2-col' },
  { num: 3, pct: 100, label: '100%', cls: 'nivel-3-col' },
  { num: 4, pct: 200, label: '200%', cls: 'nivel-4-col' },
  { num: 5, pct: 300, label: '300%', cls: 'nivel-5-col' },
];

function renderTabelaNiveis(custoFixoPorHora) {
  const tbody = document.getElementById('bodyNiveis');
  tbody.innerHTML = '';

  if (state.colaboradores.length === 0) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="7">Cadastre colaboradores na Aba 1 para ver a tabela de níveis.</td></tr>`;
    return;
  }

  state.colaboradores.forEach((col) => {
    const nome = col.nome || '(sem nome)';
    const aliquota = col.aliquota / 100;
    const base = col.custoHora + custoFixoPorHora;
    const comImposto = base / (1 - aliquota);

    const cells = NIVEIS.map((n) => {
      const preco = comImposto * (1 + n.pct / 100);
      return `<td class="${n.cls}">${fmt(preco)}</td>`;
    }).join('');

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${nome}</strong><br><small style="color:var(--text-muted)">${col.cargo}</small></td>
      <td style="color:var(--warning)">${fmt(comImposto)}</td>
      ${cells}
    `;
    tbody.appendChild(tr);
  });
}

// ─── CLASSIFICADOR DE NÍVEL ────────────────────────────────
const QUESTOES = [
  {
    id: 'q0',
    title: 'Limitadores no Contrato',
    desc: 'Quão difícil será juntar os documentos e encontrar o necessário para o processo?',
    peso: 1.5,
  },
  {
    id: 'q1',
    title: 'Risco',
    desc: 'Qual o risco de perda da causa?',
    peso: 2.0,
  },
  {
    id: 'q2',
    title: 'Complexidade do Processo',
    desc: 'Qual o grau de complexidade jurídica do caso?',
    peso: 1.8,
  },
  {
    id: 'q3',
    title: 'Potencial do Cliente',
    desc: 'Este cliente tem chance de voltar a nos procurar ou já é cliente ativo?',
    peso: -1.0,  // negativo = reduz o nível (cliente fiel pode ter desconto)
  },
  {
    id: 'q4',
    title: 'Ganhos Futuros',
    desc: 'Existe possibilidade de a causa se estender e gerar mais lucro no futuro?',
    peso: 0.8,
  },
  {
    id: 'q5',
    title: 'Ciclo Operacional Longo',
    desc: 'Por quanto tempo esse processo pode se prolongar no escritório?',
    peso: 1.2,
  },
];

const OPCOES = [
  { label: 'Super Baixo', valor: 1 },
  { label: 'Baixo', valor: 2 },
  { label: 'Médio', valor: 3 },
  { label: 'Grande', valor: 4 },
  { label: 'Muito Grande', valor: 5 },
];

// Nível definido com scores ponderados (máx teórico sem q3: ~5*7.3=36.5)
function calcularNivel(respostas) {
  let score = 0;
  let pesoTotal = 0;
  let respondidas = 0;

  QUESTOES.forEach((q) => {
    const val = respostas[q.id];
    if (val !== undefined) {
      score += val * q.peso;
      pesoTotal += Math.abs(q.peso);
      respondidas++;
    }
  });

  if (respondidas < QUESTOES.length) return null;

  // Normaliza: range esperado para nivel 1 = baixo, 5 = alto
  // Score normalizado de 0 a 1 considerando pesos positivos e negativos
  const maxPosScore = QUESTOES.reduce((s, q) => s + (q.peso > 0 ? 5 * q.peso : 1 * Math.abs(q.peso)), 0);
  const minPosScore = QUESTOES.reduce((s, q) => s + (q.peso > 0 ? 1 * q.peso : 5 * Math.abs(q.peso)), 0);
  const range = maxPosScore - minPosScore;
  const normalized = range > 0 ? (score - minPosScore) / range : 0.5;

  // Mapeia 0-1 → 1-5
  const nivel = Math.min(5, Math.max(1, Math.ceil(normalized * 5)));
  return { nivel, score, normalized };
}

function renderClassificador() {
  const grid = document.getElementById('classificadorGrid');
  grid.innerHTML = '';

  QUESTOES.forEach((q) => {
    const div = document.createElement('div');
    div.className = 'questao-card';
    div.innerHTML = `
      <div class="questao-title">${q.title}</div>
      <div class="questao-desc">${q.desc}</div>
      <div class="opcoes-row" id="opcoes_${q.id}">
        ${OPCOES.map((op) => `
          <button class="opcao-btn" data-q="${q.id}" data-val="${op.valor}"
            onclick="selecionarOpcao('${q.id}', ${op.valor}, this)">
            ${op.label}
          </button>
        `).join('')}
      </div>
    `;
    grid.appendChild(div);
  });
}

function selecionarOpcao(qId, valor, btn) {
  // Desmarca os outros da mesma questão
  document.querySelectorAll(`[data-q="${qId}"]`).forEach((b) => b.classList.remove('selected'));
  btn.classList.add('selected');
  state.classificador[qId] = valor;
  atualizarResultadoClassificador();
  
  scheduleSave();
}

function atualizarResultadoClassificador() {
  const resultado = calcularNivel(state.classificador);
  const container = document.getElementById('classificadorResult');

  if (!resultado) {
    container.innerHTML = `
      <div class="result-placeholder">
        <span>💡</span>
        <p>Responda todas as ${QUESTOES.length} questões acima para ver a sugestão de nível</p>
      </div>`;
    return;
  }

  const { nivel, normalized } = resultado;
  const nivelInfo = NIVEIS[nivel - 1];
  const clsCor = ['', 'n1', 'n2', 'n3', 'n4', 'n5'][nivel];
  const pctBar = Math.round(normalized * 100);

  const descricoes = [
    '',
    'Caso simples, cliente fiel, baixo risco. Margem conservadora é suficiente.',
    'Caso com alguns desafios, mas dentro do esperado para o escritório.',
    'Caso padrão com complexidade e risco moderados. Margem equilibrada.',
    'Caso complexo, arriscado ou com alto potencial. Margem premium recomendada.',
    'Caso de alta complexidade, alto risco ou ciclo muito longo. Margem máxima justificada.',
  ];

  container.innerHTML = `
    <div class="result-nivel">
      <div class="result-nivel-badge nivel-${nivel}">
        <span class="nivel-num">${nivel}</span>
        <span class="nivel-pct">${nivelInfo.label}</span>
      </div>
      <div class="result-nivel-info">
        <h3>Nível Recomendado: ${nivel} — Margem de ${nivelInfo.label}</h3>
        <p>${descricoes[nivel]}</p>
        <div class="result-score">
          <small style="color:var(--text-muted)">Score ponderado: ${pctBar}%</small>
          <div class="score-bar-wrap">
            <div class="score-bar nivel-${nivel}" style="width:${pctBar}%;
              background: var(--${clsCor})"></div>
          </div>
        </div>
      </div>
    </div>
  `;

  // Pré-seleciona nível na proposta
  const selNivel = document.getElementById('propostaNivel');
  if (selNivel) {
    selNivel.value = nivel;
    calcularProposta();
  }
}

// ─── PROPOSTA DE HONORÁRIOS ───────────────────────────────
function atualizarSelectProposta() {
  const sel = document.getElementById('propostaColaborador');
  const valorAtual = sel.value;
  sel.innerHTML = '<option value="">Selecione um colaborador...</option>';
  state.colaboradores.forEach((col) => {
    const nome = col.nome || `Colaborador #${col.id}`;
    const opt = document.createElement('option');
    opt.value = col.id;
    opt.textContent = `${nome} (${col.cargo})`;
    if (String(col.id) === valorAtual) opt.selected = true;
    sel.appendChild(opt);
  });
  calcularProposta();
}

function calcularProposta() {
  const colId = parseInt(document.getElementById('propostaColaborador').value);
  const nivel = parseInt(document.getElementById('propostaNivel').value);
  const horas = parseFloat(document.getElementById('propostaHoras').value) || 0;

  const resultDiv = document.getElementById('propostaResult');
  const emptyDiv = document.getElementById('propostaEmpty');

  if (!colId || !nivel || horas <= 0) {
    resultDiv.style.display = 'none';
    emptyDiv.style.display = 'flex';
    return;
  }

  const col = state.colaboradores.find((c) => c.id === colId);
  if (!col) return;

  const totalHoras = state.colaboradores.reduce((s, c) => s + c.horas, 0);
  const custoFixoPorHora = totalHoras > 0 ? state.custoFixo / totalHoras : 0;

  const aliquota = col.aliquota / 100;
  const base = col.custoHora + custoFixoPorHora;
  const comImposto = base / (1 - aliquota);
  const nivelPct = NIVEIS[nivel - 1].pct;
  const precoHora = comImposto * (1 + nivelPct / 100);
  const total = precoHora * horas;

  document.getElementById('rColaborador').textContent = col.nome || '(sem nome)';
  document.getElementById('rNivelLabel').textContent = nivel;
  document.getElementById('rPrecoHora').textContent = fmt(precoHora);
  document.getElementById('rHoras').textContent = `${horas} h`;
  document.getElementById('rTotal').textContent = fmt(total);

  emptyDiv.style.display = 'none';
  resultDiv.style.display = 'flex';

  // Salva total para o cálculo de êxito
  resultDiv.dataset.total = total;

  calcularExito();
}

function toggleExito() {
  const chk = document.getElementById('exitoToggle');
  document.getElementById('exitoFields').style.display = chk.checked ? 'flex' : 'none';
  calcularExito();
}

function calcularExito() {
  const resultDiv = document.getElementById('propostaResult');
  const totalBase = parseFloat(resultDiv.dataset.total) || 0;
  const valorAcao = unmaskMoeda(document.getElementById('exitoValorAcao')?.value);
  const percentual = parseFloat(document.getElementById('exitoPercentual')?.value) || 0;
  const exitoResult = document.getElementById('exitoResult');

  if (!document.getElementById('exitoToggle')?.checked) {
    exitoResult && (exitoResult.style.display = 'none');
    return;
  }

  const honorarioExito = valorAcao * (percentual / 100);
  const totalComExito = totalBase + honorarioExito;

  document.getElementById('rExito').textContent = fmt(honorarioExito);
  document.getElementById('rTotalComExito').textContent = fmt(totalComExito);
  if (exitoResult) exitoResult.style.display = 'flex';
}

// ─── MODAL RESUMO ─────────────────────────────────────────
function gerarPropostaPDF() {
  const colId = parseInt(document.getElementById('propostaColaborador').value);
  const nivel = parseInt(document.getElementById('propostaNivel').value);
  const horas = parseFloat(document.getElementById('propostaHoras').value) || 0;
  const col = state.colaboradores.find((c) => c.id === colId);
  if (!col || !nivel) return;

  const totalHoras = state.colaboradores.reduce((s, c) => s + c.horas, 0);
  const custoFixoPorHora = totalHoras > 0 ? state.custoFixo / totalHoras : 0;
  const aliquota = col.aliquota / 100;
  const base = col.custoHora + custoFixoPorHora;
  const comImposto = base / (1 - aliquota);
  const nivelPct = NIVEIS[nivel - 1].pct;
  const precoHora = comImposto * (1 + nivelPct / 100);
  const total = precoHora * horas;

  const temExito = document.getElementById('exitoToggle')?.checked;
  const valorAcao = unmaskMoeda(document.getElementById('exitoValorAcao')?.value);
  const pctExito = parseFloat(document.getElementById('exitoPercentual')?.value) || 0;
  const honorarioExito = valorAcao * (pctExito / 100);

  const agora = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit', month: 'long', year: 'numeric',
  });

  const exitoHtml = temExito && honorarioExito > 0 ? `
    <div class="proposta-line">
      <span>Honorário de Êxito (${pctExito}% sobre ${fmt(valorAcao)})</span>
      <strong>${fmt(honorarioExito)}</strong>
    </div>
    <div class="proposta-total" style="background:rgba(34,197,94,0.1);border-color:rgba(34,197,94,0.3)">
      <span>Total com Êxito</span>
      <strong style="color:var(--success)">${fmt(total + honorarioExito)}</strong>
    </div>
  ` : '';

  document.getElementById('modalConteudo').innerHTML = `
    <div class="modal-proposta-title">Proposta de Honorários Advocatícios</div>
    <div class="modal-proposta-date">Data: ${agora}</div>
    <div class="proposta-breakdown" style="margin-top:12px">
      <div class="proposta-line"><span>Responsável</span><strong>${col.nome || '(sem nome)'} — ${col.cargo}</strong></div>
      <div class="proposta-line"><span>Nível de Margem</span><strong>Nível ${nivel} (${NIVEIS[nivel - 1].label})</strong></div>
      <div class="proposta-line"><span>Valor da Hora</span><strong>${fmt(precoHora)}</strong></div>
      <div class="proposta-line"><span>Horas Estimadas</span><strong>${horas} h</strong></div>
      <div class="proposta-total">
        <span>Valor dos Honorários</span>
        <strong>${fmt(total)}</strong>
      </div>
      ${exitoHtml}
    </div>
    <p style="font-size:11px;color:var(--text-muted);margin-top:8px;">
      Esta proposta é de caráter interno e estimativo. Os valores podem ser ajustados conforme negociação com o cliente.
    </p>
  `;
  document.getElementById('modalOverlay').classList.add('open');
}

function fecharModal() {
  document.getElementById('modalOverlay').classList.remove('open');
}

// ─── INTEGRAÇÃO ABA 2 → ABA 3 ────────────────────────────
function enviarParaRepasse() {
  // Lê total da proposta atual
  const resultDiv = document.getElementById('propostaResult');
  const total = parseFloat(resultDiv.dataset.total);
  if (!total || isNaN(total)) return;

  // Lê nome do colaborador selecionado (para referência — não é o cliente)
  const colId = parseInt(document.getElementById('propostaColaborador').value);
  const col = state.colaboradores.find((c) => c.id === colId);
  const nivel = parseInt(document.getElementById('propostaNivel').value);
  const horas = parseFloat(document.getElementById('propostaHoras').value) || 0;
  const nivelLabel = nivel ? `Nível ${nivel} (${NIVEIS[nivel - 1].label})` : '';

  // Troca para Aba 3
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
  document.getElementById('btnTab3').classList.add('active');
  document.getElementById('tab3').classList.add('active');

  // Preenche honorários
  const campoHon = document.getElementById('r3Honorarios');
  if (campoHon) campoHon.value = total.toFixed(2);

  // Mostra toast de confirmação
  mostrarToast(
    `Proposta de ${col ? col.nome : 'colaborador'} (${nivelLabel}, ${horas}h) — R$ ${total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} enviada para Repasse Parceiro.`
  );

  // Recalcula repasse com o novo valor
  calcularRepasse();
}

// ─── TOAST DE NOTIFICAÇÃO ─────────────────────────────────
function mostrarToast(msg) {
  let toast = document.getElementById('toastNotif');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toastNotif';
    toast.style.cssText = `
      position:fixed; bottom:24px; left:50%; transform:translateX(-50%);
      background:#1e2538; border:1px solid #6366f1; border-radius:10px;
      color:#e2e8f0; font-size:13px; font-family:'Inter',sans-serif;
      padding:12px 20px; z-index:9999; box-shadow:0 4px 24px rgba(0,0,0,0.5);
      max-width:90vw; text-align:center; opacity:0; transition:opacity 0.3s;
    `;
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.style.opacity = '1';
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => { toast.style.opacity = '0'; }, 3500);
}


// ─── DADOS DE DEMONSTRAÇÃO ────────────────────────────────
function carregarDemonstração() {
  // Colaboradores de exemplo para facilitar os testes
  state.colaboradores = [
    { id: uid(), nome: 'Felipe Gurjão', cargo: 'Sócio', remuneracao: 15000, horas: 80, custoHora: 187.50, aliquota: 4.5 },
    { id: uid(), nome: 'Ana Carolina', cargo: 'Advogado', remuneracao: 8000, horas: 100, custoHora: 80.00, aliquota: 10.0 },
  ];
  const cf = document.getElementById('custoFixo');
  if (cf) {
    cf.value = "R$ 8.544,00";
  }
  document.getElementById('impostoEscritorio').value = 10;
  renderColaboradores();
  recalcular();
}

// ─── ABA 3: REPASSE PARA ADVOGADO PARCEIRO ───────────────

/** Calcula custo administrativo por processo (auto) e chama calcularRepasse */
function calcularCustoProcesso() {
  const numProc = parseFloat(document.getElementById('r3NumProcessos')?.value) || 0;
  const custoFixoAtual = state.custoFixo || unmaskMoeda(document.getElementById('custoFixo')?.value) || 0;

  const custoAuto = numProc > 0 ? custoFixoAtual / numProc : 0;
  const campoAuto = document.getElementById('r3CustoProcessoAuto');
  if (campoAuto) campoAuto.value = fmt(custoAuto);

  calcularRepasse();
}

/** Motor principal do cálculo de repasse */
function calcularRepasse() {
  const cliente = document.getElementById('r3Cliente')?.value?.trim() || '';
  const honorarios = unmaskMoeda(document.getElementById('r3Honorarios')?.value);
  const meses = parseFloat(document.getElementById('r3Meses')?.value) || 0;
  const percRepasse = parseFloat(document.getElementById('r3PercRepasse')?.value) ?? 20;

  // Custo por processo/mês: prefere manual se preenchido, senão usa automático
  const custoManual = unmaskMoeda(document.getElementById('r3CustoProcessoManual')?.value);
  const custoAuto = unmaskMoeda(document.getElementById('r3CustoProcessoAuto')?.value);
  const custoPorMes = custoManual > 0 ? custoManual : custoAuto;

  const resultCard = document.getElementById('r3ResultCard');
  const emptyDiv = document.getElementById('r3Empty');

  // Precisa de honorários e meses para calcular
  if (honorarios <= 0 || meses <= 0) {
    resultCard.style.display = 'none';
    emptyDiv.style.display = 'flex';
    return;
  }

  const custoTotal = custoPorMes * meses;
  const saldo = honorarios - custoTotal;
  const repasse = saldo > 0 ? saldo * (percRepasse / 100) : 0;
  const ficaEscrit = saldo > 0 ? saldo * (1 - percRepasse / 100) : saldo;
  const percEscrit = (100 - percRepasse).toFixed(2);

  // Atualiza labels com percentuais dinâmicos
  document.getElementById('r3vRepasseLabel').textContent = `Repasse ao Parceiro (${percRepasse}%)`;
  document.getElementById('r3vEscritorioLabel').textContent = `Fica no Escritório (${percEscrit}%)`;

  // Preenche valores
  document.getElementById('r3vHonorarios').textContent = fmt(honorarios);
  document.getElementById('r3vCustoTotal').textContent = fmt(custoTotal);
  document.getElementById('r3vCustoDesc').textContent =
    custoPorMes > 0
      ? `${fmt(custoPorMes)}/mês × ${meses} mês${meses > 1 ? 'es' : ''}`
      : '(sem custo adm. informado)';
  document.getElementById('r3vSaldo').textContent = fmt(saldo);
  document.getElementById('r3vRepasse').textContent = fmt(repasse);
  document.getElementById('r3vEscritorio').textContent = fmt(ficaEscrit);

  // Alerta se custo supera honorários
  const alerta = document.getElementById('r3Alerta');
  alerta.style.display = custoTotal > honorarios ? 'block' : 'none';

  // Subtitle com nome do cliente
  document.getElementById('r3ClienteLabel').textContent =
    cliente ? `Cliente: ${cliente}` : 'Resultado do cálculo de repasse';

  emptyDiv.style.display = 'none';
  resultCard.style.display = 'block';
}

/** Gera resumo no modal para impressão */
function gerarRepassePDF() {
  const cliente = document.getElementById('r3Cliente')?.value?.trim() || 'Não informado';
  const honorarios = unmaskMoeda(document.getElementById('r3Honorarios')?.value);
  const meses = parseFloat(document.getElementById('r3Meses')?.value) || 0;
  const percRepasse = parseFloat(document.getElementById('r3PercRepasse')?.value) ?? 20;
  const custoManual = unmaskMoeda(document.getElementById('r3CustoProcessoManual')?.value);
  const custoAuto = unmaskMoeda(document.getElementById('r3CustoProcessoAuto')?.value);
  const custoPorMes = custoManual > 0 ? custoManual : custoAuto;
  const custoTotal = custoPorMes * meses;
  const saldo = honorarios - custoTotal;
  const repasse = saldo > 0 ? saldo * (percRepasse / 100) : 0;
  const ficaEscrit = saldo > 0 ? saldo * (1 - percRepasse / 100) : saldo;
  const percEscrit = (100 - percRepasse).toFixed(2);

  const agora = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit', month: 'long', year: 'numeric',
  });

  document.getElementById('modalConteudo').innerHTML = `
    <div class="modal-proposta-title">Cálculo de Repasse — Advogado Parceiro</div>
    <div class="modal-proposta-date">Data: ${agora}</div>
    <div class="proposta-breakdown" style="margin-top:12px">
      <div class="proposta-line"><span>Cliente</span><strong>${cliente}</strong></div>
      <div class="proposta-line"><span>Honorários Líquidos</span><strong>${fmt(honorarios)}</strong></div>
      <div class="proposta-line">
        <span>Custo Administrativo (${fmt(custoPorMes)}/mês × ${meses} meses)</span>
        <strong style="color:var(--danger)">${fmt(custoTotal)}</strong>
      </div>
      <div class="proposta-line"><span>Saldo Líquido</span><strong>${fmt(saldo)}</strong></div>
      <div class="proposta-total" style="background:rgba(245,158,11,0.1);border-color:rgba(245,158,11,0.3)">
        <span>Repasse ao Parceiro (${percRepasse}%)</span>
        <strong style="color:var(--warning)">${fmt(repasse)}</strong>
      </div>
      <div class="proposta-total" style="margin-top:8px;background:rgba(34,197,94,0.1);border-color:rgba(34,197,94,0.3)">
        <span>Fica no Escritório (${percEscrit}%)</span>
        <strong style="color:var(--success)">${fmt(ficaEscrit)}</strong>
      </div>
    </div>
    <p style="font-size:11px;color:var(--text-muted);margin-top:8px;">
      Este cálculo é interno e estimativo. O repasse efetivo pode variar conforme o acordo entre as partes.
    </p>
  `;
  document.getElementById('modalOverlay').classList.add('open');
}

// ─── INICIALIZAÇÃO ─────────────────────────────────────────
function init() {
  renderColaboradores();
  renderClassificador();
  recalcular();
}

document.addEventListener('DOMContentLoaded', init);

