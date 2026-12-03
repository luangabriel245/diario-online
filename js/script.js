/* ==========================================================================
   DIÁRIO DO PROFESSOR — script.js
   --------------------------------------------------------------------------
   Toda a lógica do sistema: dados, cálculos de média/frequência, telas,
   formulários, backup e eventos. Não usa bibliotecas externas.

   Organização do arquivo:
     1. Utilidades        – DOM, formatação de números, datas
     2. Estado            – modelo de dados, validação (sanitize), salvar/carregar
     3. Cálculo           – média, nota necessária, faltas e situação do aluno
     4. Textos e células  – frases e HTML das células das tabelas
     5. Toast e diálogos  – avisos, janelas e confirmações
     6. Renderização      – cabeçalho, resumo e abas
     7. Aba Alunos
     8. Aba Notas
     9. Aba Presença
    10. Ficha do aluno e cadastro
    11. Semestres
    12. Backup
    13. Eventos (cliques, digitação, formulários)

   Modelo de dados (salvo no localStorage com a chave 'diario_professor_v1'):
     {
       version: 2,
       currentSemId: 'id do semestre aberto',
       semesters: [{ id, name, passAvg, maxGrade, minAtt, totalClasses,
                     evaluations: [{ id, name, weight }],
                     classes:     [{ id, date, topic }] }],
       students:  [{ id, name, contact, notes,
                     grades:     { [semId]: { [evalId]: nota } },
                     attendance: { [semId]: { [classId]: 'P' | 'N' } } }]
     }
     Presença: 'P' = presença confirmada | 'N' = aula que não conta para o aluno
     | ausência de valor = FALTA (presença não confirmada).
   ========================================================================== */

/* Tudo fica dentro de uma função auto-executável (IIFE) para não poluir o
   escopo global do navegador. */
(function(){
/* Modo estrito: o navegador avisa sobre erros comuns de programação. */
'use strict';

/* ==========================================================================
   1. UTILIDADES
   Funções pequenas e reutilizáveis: DOM, números, datas e textos.
   ========================================================================== */
/* Chave usada para guardar os dados no localStorage do navegador. */
var KEY='diario_professor_v1';
/* Margem mínima para comparar números decimais sem erro de arredondamento. */
var EPS=1e-9;
/**
 * Atalho para document.querySelector.
 * @param {string} s seletor CSS
 * @param {Element} [r] elemento onde procurar (padrão: documento)
 */
function $(s,r){return (r||document).querySelector(s);}
/**
 * Atalho para querySelectorAll que devolve um array de verdade.
 */
function $$(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s));}
/**
 * Escapa caracteres especiais (&, <, >, aspas) para inserir texto do usuário no HTML
 * sem risco de quebrar a página ou injetar código.
 */
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
/**
 * Gera um identificador único (data/hora + parte aleatória) para alunos, aulas etc.
 */
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,9);}
/**
 * Retorna true se o valor é um objeto simples (não nulo e não array).
 */
function isObj(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
/**
 * Converte para número; se não for válido, devolve o valor padrão d.
 */
function toNum(v,d){var n=typeof v==='number'?v:parseFloat(v);return isFinite(n)?n:d;}
/**
 * Limpa um id vindo de backup, deixando só letras, números, _ e -; gera outro se ficar vazio.
 */
function cleanId(v){var s=String(v==null?'':v).replace(/[^\w-]/g,'');return s||uid();}
/**
 * Troca -0 por 0 (evita mostrar "-0" na tela).
 */
function z(x){return x===0?0:x;}
/* Formatadores de número no padrão brasileiro (vírgula decimal):
   nf  = até 2 casas | nf1 = até 1 casa (porcentagens)
   nfc = sempre 2 casas (médias e valores calculados) | nfg = até 3 casas (notas) */
var nf=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
var nf1=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1});
var nfc=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
var nfg=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:3});
/**
 * Formata número com até 2 casas decimais (usado em regras: média mínima, pesos em %).
 */
function fmt(n){return nf.format(z(Math.round(n*100)/100));}
/**
 * Formata uma NOTA digitada com até 3 casas decimais.
 */
function fmtG(n){return nfg.format(z(Math.round(n*1000)/1000));}
/* valores calculados: 2 casas, truncados (nunca mostra 6,00 para 5,996) */
/**
 * Formata valor CALCULADO (média, pontos) com 2 casas, TRUNCANDO.
 * Exemplo: 5,996 aparece como 5,99 e nunca como 6,00 antes de atingir o mínimo.
 */
function fmtC(n){return nfc.format(z(Math.floor(n*100+1e-6)/100));}
/* nota necessária: 2 casas, arredondada para cima */
/**
 * Formata a nota NECESSÁRIA com 2 casas, arredondando PARA CIMA
 * (assim o valor mostrado nunca é menor que o realmente preciso).
 */
function fmtUp(n){return nfc.format(z(Math.ceil(n*100-1e-6)/100));}
/**
 * Formata porcentagem com 1 casa decimal. Ex.: 85,7%
 */
function fmtPct(n){return nf1.format(z(Math.round(n*10)/10))+'%';}
/**
 * Converte número para texto com vírgula decimal (para exibir em campos de digitação).
 */
function decStr(n){return String(n).replace('.',',');}
/**
 * Lê um texto como número decimal aceitando vírgula ou ponto.
 * Retorna null se o texto for inválido (negativo, letras, vazio...).
 */
function parseDec(str){
  var r=String(str).trim().replace(',','.');
  if(!/^\d+(\.\d+)?$/.test(r))return null;
  return parseFloat(r);
}
/**
 * Coloca zero à esquerda em números menores que 10 (7 -> "07").
 */
function pad(n){return n<10?'0'+n:''+n;}
/**
 * Data de hoje no formato AAAA-MM-DD (hora local).
 */
function todayISO(){var d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
/**
 * Converte AAAA-MM-DD para DD/MM.
 */
function fmtDate(iso){var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(iso||'');return m?m[3]+'/'+m[2]:'--/--';}
/**
 * Converte AAAA-MM-DD para DD/MM/AAAA.
 */
function fmtDateY(iso){var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(iso||'');return m?m[3]+'/'+m[2]+'/'+m[1]:'--/--/----';}
/**
 * Confere se o texto é uma data real no formato AAAA-MM-DD (rejeita 31/02 etc.).
 */
function validISO(s){
  var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s||'');if(!m)return false;
  var y=+m[1],mo=+m[2],d=+m[3];var dt=new Date(y,mo-1,d);
  return dt.getFullYear()===y&&dt.getMonth()===mo-1&&dt.getDate()===d;
}
/**
 * Escolhe singular ou plural conforme a quantidade n.
 */
function plural(n,s,p){return n===1?s:p;}

/* ==========================================================================
   2. ESTADO
   Modelo de dados, validação, carregamento e gravação no navegador.
   ========================================================================== */
/**
 * Cria um semestre novo.
 * @param {string} name nome (ex.: 2026.1)
 * @param {object} [base] semestre de onde copiar regras e avaliações (notas e aulas não são copiadas)
 */
function newSemester(name,base){
  return {
    id:uid(),name:name,
    passAvg:base?base.passAvg:6,
    maxGrade:base?base.maxGrade:10,
    minAtt:base?base.minAtt:75,
    totalClasses:base?base.totalClasses:40,
    evaluations:base?base.evaluations.map(function(e){return {id:uid(),name:e.name,weight:e.weight};}):
      [{id:uid(),name:'Prova 1',weight:1},{id:uid(),name:'Prova 2',weight:1},{id:uid(),name:'Trabalho',weight:1}],
    classes:[]
  };
}
/**
 * Nome padrão do primeiro semestre: ano atual + .1 (jan–jun) ou .2 (jul–dez).
 */
function defaultSemesterName(){var d=new Date();return d.getFullYear()+'.'+(d.getMonth()<6?1:2);}
/**
 * Estado inicial do sistema: um semestre e nenhum aluno.
 */
function defaultState(){var s=newSemester(defaultSemesterName());return {version:2,currentSemId:s.id,semesters:[s],students:[]};}

/**
 * Valida e normaliza dados vindos do localStorage ou de um backup.
 * Garante tipos corretos, limites válidos e ids seguros. Também migra dados da versão 1
 * (presença P/F) para a versão 2 (P confirmado, vazio = falta, N = não conta).
 * @returns {object|null} estado válido ou null se os dados forem inutilizáveis
 */
function sanitize(d){
  if(!isObj(d)||!Array.isArray(d.semesters)||!Array.isArray(d.students))return null;
  /* Semestres: garante limites válidos (nota máxima, média mínima, frequência, total de aulas). */
  var semesters=d.semesters.filter(isObj).map(function(s){
    var max=toNum(s.maxGrade,10);if(!(max>0)||max>1000)max=10;
    var pass=toNum(s.passAvg,6);if(!(pass>0))pass=6;if(pass>max)pass=max;
    var att=toNum(s.minAtt,75);if(att<0)att=0;if(att>100)att=100;
    var tot=Math.round(toNum(s.totalClasses,40));if(!(tot>=1))tot=40;if(tot>1000)tot=1000;
    return {
      id:cleanId(s.id),name:String(s.name||'Semestre').slice(0,40),
      passAvg:pass,maxGrade:max,minAtt:att,totalClasses:tot,
      evaluations:(Array.isArray(s.evaluations)?s.evaluations:[]).filter(isObj).map(function(e){
        var w=toNum(e.weight,1);if(!(w>=0.01))w=1;if(w>1000)w=1000;
        return {id:cleanId(e.id),name:String(e.name||'Avaliação').slice(0,40),weight:w};
      }),
      classes:(Array.isArray(s.classes)?s.classes:[]).filter(isObj).map(function(c){
        return {id:cleanId(c.id),date:validISO(c.date)?c.date:todayISO(),topic:String(c.topic||'').slice(0,80)};
      })
    };
  });
  if(!semesters.length)return null;
  /* Alunos: mantém só notas numéricas e presenças 'P', 'N' ou 'F' (antigo). */
  var students=d.students.filter(isObj).map(function(st){
    var grades={},att={};
    if(isObj(st.grades)){Object.keys(st.grades).forEach(function(k){
      if(!isObj(st.grades[k]))return;grades[k]={};
      Object.keys(st.grades[k]).forEach(function(e){var v=st.grades[k][e];if(typeof v==='number'&&isFinite(v)&&v>=0)grades[k][e]=v;});
    });}
    if(isObj(st.attendance)){Object.keys(st.attendance).forEach(function(k){
      if(!isObj(st.attendance[k]))return;att[k]={};
      Object.keys(st.attendance[k]).forEach(function(c){var v=st.attendance[k][c];if(v==='P'||v==='N'||v==='F')att[k][c]=v;});
    });}
    return {id:cleanId(st.id),name:String(st.name||'Aluno').slice(0,80),contact:String(st.contact||'').slice(0,80),notes:String(st.notes||'').slice(0,500),grades:grades,attendance:att};
  });
  /* Migração: no formato antigo, 'F' vira falta (sem valor) e aula sem registro vira 'N' (não conta). */
  var legacy=d.version!==2;
  students.forEach(function(st){
    semesters.forEach(function(s){
      var a=st.attendance[s.id];
      if(!a){if(!legacy)return;a=st.attendance[s.id]={};}
      s.classes.forEach(function(cl){
        var v=a[cl.id];
        if(v==='F'){delete a[cl.id];}
        else if(legacy&&v!=='P'){a[cl.id]='N';}
      });
    });
  });
  var cur=semesters.some(function(s){return s.id===d.currentSemId;})?d.currentSemId:semesters[0].id;
  return {version:2,currentSemId:cur,semesters:semesters,students:students};
}

/* Evita repetir o aviso de erro ao salvar. */
var saveWarned=false;
/**
 * Lê os dados salvos no navegador; se não houver (ou estiverem inválidos), cria um estado novo.
 */
function load(){
  try{
    var raw=localStorage.getItem(KEY);
    if(raw){var s=sanitize(JSON.parse(raw));if(s)return s;}
  }catch(e){}
  return defaultState();
}
/**
 * Grava o estado no localStorage. Se o navegador impedir, avisa uma vez para usar o Backup.
 */
function save(){
  try{localStorage.setItem(KEY,JSON.stringify(state));}
  catch(e){
    if(!saveWarned){saveWarned=true;toast('Não foi possível salvar neste navegador. Use o Backup para guardar seus dados.','err');}
  }
}
/* Estado principal: todos os dados do sistema (carregados ao abrir a página). */
var state=load();
/* Estado apenas visual (não é salvo): aba aberta, texto da busca e filtro. */
var ui={tab:'overview',search:'',filter:'all'};

/**
 * Retorna o semestre atualmente selecionado.
 */
function sem(){
  for(var i=0;i<state.semesters.length;i++){if(state.semesters[i].id===state.currentSemId)return state.semesters[i];}
  return state.semesters[0];
}
/**
 * Busca um aluno pelo id (retorna null se não existir).
 */
function findStudent(id){for(var i=0;i<state.students.length;i++){if(state.students[i].id===id)return state.students[i];}return null;}
/**
 * Busca um semestre pelo id (retorna null se não existir).
 */
function findSem(id){for(var i=0;i<state.semesters.length;i++){if(state.semesters[i].id===id)return state.semesters[i];}return null;}
/**
 * HTML de um botão com o nome do aluno que abre a ficha dele.
 */
function nameBtn(st){return '<button class="link name" data-action="student-open" data-id="'+esc(st.id)+'">'+esc(st.name)+'</button>';}
/**
 * Cópia da lista de alunos em ordem alfabética (ignora acentos e maiúsculas).
 */
function sortedStudents(){
  return state.students.slice().sort(function(a,b){return a.name.localeCompare(b.name,'pt-BR',{sensitivity:'base'});});
}
/**
 * Cópia das aulas de um semestre em ordem de data.
 */
function sortedClasses(s){
  return s.classes.slice().sort(function(a,b){return a.date<b.date?-1:a.date>b.date?1:0;});
}

/* ==========================================================================
   3. CÁLCULO
   Média ponderada, nota necessária, faltas e situação do aluno.
   ========================================================================== */
/**
 * Calcula, a partir das regras do semestre, o total de aulas e o máximo de faltas permitido.
 * Se houver mais aulas registradas que o previsto, o total é ajustado automaticamente.
 */
function semLimits(s){
  var total=Math.max(s.totalClasses,s.classes.length);
  var maxAbs=Math.floor(total*(1-s.minAtt/100)+EPS);
  return {total:total,maxAbs:maxAbs};
}
/**
 * NÚCLEO DO SISTEMA: calcula tudo de um aluno em um semestre.
 * Média ponderada, pontos acumulados, nota necessária nas avaliações restantes,
 * presenças, faltas, frequência e a situação final (aprovado, em risco, reprovado...).
 * @param {object} st aluno
 * @param {object} s semestre
 * @returns {object} resultado com todos os valores usados nas telas
 */
function calc(st,s){
  /* Notas e presenças do aluno neste semestre (objetos vazios se não houver). */
  var g=isObj(st.grades[s.id])?st.grades[s.id]:{};
  var a=isObj(st.attendance[s.id])?st.attendance[s.id]:{};
  /* Soma ponderada das notas lançadas:
     totalW = soma dos pesos de todas as avaliações | gradedW = pesos das já lançadas
     earned = soma de (nota x peso) | gradedN = quantidade já lançada */
  var totalW=0,gradedW=0,earned=0,gradedN=0;
  s.evaluations.forEach(function(e){
    totalW+=e.weight;
    var v=g[e.id];
    if(typeof v==='number'&&isFinite(v)){gradedW+=e.weight;earned+=v*e.weight;gradedN++;}
  });
  /* remN = avaliações que ainda faltam | remW = soma dos pesos que ainda faltam */
  var remN=s.evaluations.length-gradedN;
  var remW=totalW-gradedW;if(remN===0||remW<EPS)remW=0;
  /* Média atual: considera só as avaliações já lançadas. */
  var curAvg=gradedW>0?earned/gradedW:null;
  /* Pontos acumulados na escala final (o que já foi garantido na média final). */
  var acc=totalW>0?earned/totalW:0;
  /* Estado da nota:
     none = sem avaliações | passed = tudo lançado e aprovado | failed = reprovado ou impossível
     secured = já garantida mesmo com zero nas restantes | open = ainda depende das restantes.
     needed = média necessária nas avaliações restantes: (mínimo x totalW - earned) / remW */
  var needed=null,gradeState;
  if(totalW<=0){gradeState='none';}
  else if(remW===0){gradeState=acc>=s.passAvg-EPS?'passed':'failed';}
  else{
    needed=(s.passAvg*totalW-earned)/remW;
    if(needed<=EPS)gradeState='secured';
    else if(needed>s.maxGrade+EPS)gradeState='failed';
    else gradeState='open';
  }
  /* Presenças: 'N' não conta; P = confirmadas; faltas = aulas contadas - presenças. */
  var P=0,held=0;
  s.classes.forEach(function(cl){var v=a[cl.id];if(v==='N')return;held++;if(v==='P')P++;});
  var F=held-P;
  /* Limite de faltas do semestre e quantas faltas ainda restariam (usado só na situação). */
  var lim=semLimits(s);
  var absLeft=lim.maxAbs-F;
  var remClasses=Math.max(0,lim.total-s.classes.length);
  var attPct=held>0?P/held*100:null;
  var attFailed=absLeft<0;

  /* Situação final: reprovado por nota e/ou falta; senão aprovado, nota garantida,
     em risco (nota difícil ou faltas no limite) ou em andamento. */
  var gradeOk=gradeState==='passed'||gradeState==='secured';
  var gradeFail=gradeState==='failed';
  var status,label;
  if(gradeFail||attFailed){
    status='failed';
    label='Reprovado por '+(gradeFail&&attFailed?'nota e falta':gradeFail?'nota':'falta');
  }else if(gradeState==='none'){
    status='pending';
  }else{
    var gradeRisk=gradeState==='open'&&needed>s.passAvg+(s.maxGrade-s.passAvg)*0.75;
    var absRisk=remClasses>0&&absLeft<=1;
    if(gradeOk&&remClasses===0)status='approved';
    else if(gradeRisk||absRisk)status='risk';
    else if(gradeOk)status='secured';
    else status='ongoing';
  }
  return {
    pass:s.passAvg,max:s.maxGrade,totalW:totalW,remW:remW,remN:remN,gradedN:gradedN,
    curAvg:curAvg,acc:acc,needed:needed,gradeState:gradeState,
    P:P,F:F,held:held,total:lim.total,maxAbs:lim.maxAbs,absLeft:absLeft,remClasses:remClasses,attPct:attPct,attFailed:attFailed,
    status:status,label:label
  };
}

/* Rótulo e cor (classe CSS do badge) de cada situação possível do aluno. */
var STATUS={
  approved:{label:'Aprovado',cls:'ok'},
  secured:{label:'Nota garantida',cls:'ok'},
  ongoing:{label:'Em andamento',cls:'info'},
  risk:{label:'Em risco',cls:'warn'},
  failed:{label:'Reprovado',cls:'bad'},
  pending:{label:'Sem avaliações',cls:'muted'}
};

/* ==========================================================================
   4. TEXTOS E CÉLULAS
   Frases explicativas e HTML das células reaproveitadas nas tabelas.
   ========================================================================== */
/**
 * Frase sobre o que falta na NOTA para ser aprovado.
 */
function gradeNeedText(c){
  switch(c.gradeState){
    case 'none':return 'Cadastre as avaliações do semestre';
    case 'passed':return 'Média final '+fmtC(c.acc)+' (mínimo '+fmt(c.pass)+')';
    case 'secured':return 'Nota já garantida';
    case 'open':return 'Precisa de <b>'+fmtUp(c.needed)+'</b> de média '+(c.remN===1?'na avaliação restante':'nas '+c.remN+' avaliações restantes');
    default:
      return c.remN===0?'Média final '+fmtC(c.acc)+' (mínimo '+fmt(c.pass)+')'
        :'Não alcança mais a média (exigiria '+fmtUp(c.needed)+' em cada restante)';
  }
}
/**
 * Classe de cor (verde/vermelho) conforme o estado da nota.
 */
function gradeClass(c){
  if(c.gradeState==='failed')return 't-bad';
  if(c.gradeState==='passed'||c.gradeState==='secured')return 't-ok';
  return '';
}
/**
 * Frase com a quantidade de faltas do aluno (avisa se passou do limite do semestre).
 */
function attNeedText(c){
  return c.F+' '+plural(c.F,'falta','faltas')+(c.attFailed?' (acima do limite do semestre)':'');
}
/* Renderizadores de células: cada função recebe o resultado de calc() e devolve
   o HTML da célula. O atributo data-cell da tabela diz qual usar em refreshRow(). */
var cellR={
  /* Média atual: verde se já alcança o mínimo, amarelo se ainda não. */
  avg:function(c){
    if(c.curAvg==null)return '<span class="dim">—</span>';
    return '<strong class="num '+(c.curAvg>=c.pass-EPS?'t-ok':'t-warn')+'">'+fmtC(c.curAvg)+'</strong>';
  },
  /* Frequência (%) com a contagem de faltas logo abaixo. */
  att:function(c){
    if(c.attPct==null)return '<span class="dim">—</span>';
    return '<strong class="'+(c.attFailed?'t-bad':'')+'">'+fmtPct(c.attPct)+'</strong><div class="sub">'+c.F+' '+plural(c.F,'falta','faltas')+'</div>';
  },
  /* O que falta para aprovar: situação da nota + faltas. */
  need:function(c){
    return '<div class="'+gradeClass(c)+'">'+gradeNeedText(c)+'</div><div class="sub '+(c.attFailed?'t-bad':'')+'">'+attNeedText(c)+'</div>';
  },
  /* Quantidade de faltas (vermelho se passou do limite). */
  abs:function(c){
    return '<strong class="num '+(c.attFailed?'t-bad':'')+'">'+c.F+'</strong>';
  },
  /* Só a porcentagem de frequência. */
  pct:function(c){
    if(c.attPct==null)return '<span class="dim">—</span>';
    return '<strong class="'+(c.attFailed?'t-bad':'')+'">'+fmtPct(c.attPct)+'</strong>';
  },
  /* Selo com a situação do aluno. */
  status:function(c){
    var m=STATUS[c.status];
    return '<span class="badge '+m.cls+'">'+esc(c.label||m.label)+'</span>';
  }
};
/**
 * Atualiza só as células calculadas de uma linha da tabela (sem redesenhar tudo).
 * Assim o cursor não sai do campo que está sendo digitado.
 */
function refreshRow(id){
  var row=$('#view tr[data-student="'+id+'"]');if(!row)return;
  var st=findStudent(id);if(!st)return;
  var c=calc(st,sem());
  $$('[data-cell]',row).forEach(function(td){var f=cellR[td.getAttribute('data-cell')];if(f)td.innerHTML=f(c);});
}

/* ==========================================================================
   5. TOAST E DIÁLOGOS
   Avisos rápidos, janelas (dialog) e caixa de confirmação.
   ========================================================================== */
/* Guarda o temporizador do aviso para poder reiniciá-lo. */
var toastTimer=null;
/**
 * Mostra um aviso rápido na parte de baixo da tela.
 * @param {string} msg texto
 * @param {string} [type] 'err' para aviso de erro (vermelho)
 */
function toast(msg,type){
  var t=$('#toast');t.textContent=msg;t.className='show'+(type==='err'?' err':'');
  clearTimeout(toastTimer);toastTimer=setTimeout(function(){t.className='';},3400);
}
/* Janela principal (elemento <dialog>) usada para ficha, formulários e backup. */
var dlg=$('#dlg');
/**
 * Abre a janela principal com o HTML informado.
 */
function openModal(html){
  dlg.innerHTML=html;
  if(!dlg.open){dlg.showModal();}
  dlg.scrollTop=0;
}
/* Clicar fora da janela (no fundo escuro) fecha a janela. */
dlg.addEventListener('click',function(e){if(e.target===dlg)dlg.close();});
/* Ao fechar, limpa o conteúdo da janela. */
dlg.addEventListener('close',function(){dlg.innerHTML='';});

/**
 * Caixa de confirmação própria (substitui confirm(), que pode ser bloqueado).
 * @returns {Promise<boolean>} true se o usuário confirmar
 */
function confirmBox(msg,okLabel,danger){
  return new Promise(function(resolve){
    var d=$('#confirmDlg');
    var settled=false;
    d.innerHTML='<div class="modal-in small"><p class="confirm-msg">'+esc(msg)+'</p><div class="modal-foot">'+
      '<button type="button" class="btn" data-c="no">Cancelar</button>'+
      '<button type="button" class="btn '+(danger===false?'primary':'danger-solid')+'" data-c="yes">'+esc(okLabel||'Confirmar')+'</button></div></div>';
    function finish(v){
      if(settled)return;settled=true;
      d.removeEventListener('click',onClick);d.removeEventListener('close',onClose);
      if(d.open)d.close();
      resolve(v);
    }
    function onClick(e){
      var b=e.target.closest('[data-c]');
      if(b){finish(b.getAttribute('data-c')==='yes');}
      else if(e.target===d){finish(false);}
    }
    function onClose(){finish(false);}
    d.addEventListener('click',onClick);d.addEventListener('close',onClose);
    d.showModal();
  });
}
/**
 * Mostra uma mensagem de erro dentro de um formulário.
 */
function showFormErr(form,msg){var p=$('.form-err',form);if(p)p.textContent=msg;}

/* ==========================================================================
   6. RENDERIZAÇÃO GERAL
   Desenha seletor de semestre, resumo, abas e a aba ativa.
   ========================================================================== */
/**
 * Redesenha tudo: seletor de semestre, resumo, abas e a aba ativa.
 */
function renderAll(){renderSemSelect();renderSummary();renderTabs();renderView();}
/**
 * Preenche o seletor de semestre do topo.
 */
function renderSemSelect(){
  $('#semSelect').innerHTML=state.semesters.map(function(s){
    return '<option value="'+esc(s.id)+'"'+(s.id===state.currentSemId?' selected':'')+'>'+esc(s.name)+'</option>';
  }).join('');
}
/**
 * Marca visualmente qual aba está ativa.
 */
function renderTabs(){
  $$('.tab').forEach(function(b){b.setAttribute('aria-selected',b.getAttribute('data-tab')===ui.tab?'true':'false');});
}
/**
 * Desenha as regras do semestre e os cartões de resumo
 * (alunos, média da turma, frequência média, aprovados, em risco, reprovados).
 */
function renderSummary(){
  var s=sem();
  var cs=state.students.map(function(st){return calc(st,s);});
  function mean(a){return a.length?a.reduce(function(x,y){return x+y;},0)/a.length:null;}
  var avg=mean(cs.filter(function(c){return c.curAvg!=null;}).map(function(c){return c.curAvg;}));
  var att=mean(cs.filter(function(c){return c.attPct!=null;}).map(function(c){return c.attPct;}));
  function cnt(list){return cs.filter(function(c){return list.indexOf(c.status)>=0;}).length;}
  var lim=semLimits(s);
  var html='<p class="rules">Média mínima <b>'+fmt(s.passAvg)+'</b> de '+fmt(s.maxGrade)+
    ' &nbsp;|&nbsp; Frequência mínima <b>'+fmt(s.minAtt)+'%</b>'+
    ' &nbsp;|&nbsp; '+lim.total+' aulas previstas (máx. <b>'+lim.maxAbs+'</b> '+plural(lim.maxAbs,'falta','faltas')+')'+
    ' &nbsp;|&nbsp; '+s.classes.length+' '+plural(s.classes.length,'aula dada','aulas dadas')+'</p>';
  html+='<div class="stats">'+
    stat('Alunos',String(state.students.length))+
    stat('Média da turma',avg==null?'—':fmtC(avg))+
    stat('Frequência média',att==null?'—':fmtPct(att))+
    stat('Aprovados ou com nota garantida',String(cnt(['approved','secured'])))+
    stat('Em risco',String(cnt(['risk'])),true)+
    stat('Reprovados',String(cnt(['failed'])))+
    '</div>';
  $('#summary').innerHTML=html;
}
/**
 * HTML de um cartão de resumo. hl = destaque amarelo.
 */
function stat(label,value,hl){
  return '<div class="stat'+(hl?' hl':'')+'"><div class="v">'+esc(value)+'</div><div class="l">'+esc(label)+'</div></div>';
}
/**
 * Desenha a aba selecionada.
 */
function renderView(){
  if(ui.tab==='grades')renderGradesView();
  else if(ui.tab==='attendance')renderAttView();
  else renderOverview();
}

/* ==========================================================================
   7. ABA ALUNOS
   Lista geral com busca, filtro e situação de cada aluno.
   ========================================================================== */
/* Opções do filtro de situação da aba Alunos (v = valor, l = texto, f = regra). */
var FILTERS=[
  {v:'all',l:'Todas as situações',f:function(){return true;}},
  {v:'risk',l:'Em risco',f:function(c){return c.status==='risk';}},
  {v:'failed',l:'Reprovados',f:function(c){return c.status==='failed';}},
  {v:'ok',l:'Aprovados / nota garantida',f:function(c){return c.status==='approved'||c.status==='secured';}},
  {v:'going',l:'Em andamento',f:function(c){return c.status==='ongoing'||c.status==='pending';}}
];
/**
 * Desenha a barra de busca/filtro da aba Alunos e chama a tabela.
 */
function renderOverview(){
  $('#view').innerHTML='<div class="toolbar">'+
    '<input id="ovSearch" class="in grow" type="search" placeholder="Buscar aluno pelo nome" aria-label="Buscar aluno" autocomplete="off" value="'+esc(ui.search)+'">'+
    '<select id="ovFilter" class="in" aria-label="Filtrar por situação">'+
      FILTERS.map(function(f){return '<option value="'+f.v+'"'+(f.v===ui.filter?' selected':'')+'>'+f.l+'</option>';}).join('')+
    '</select>'+
    '<button class="btn primary" data-action="student-new">Novo aluno</button></div>'+
    '<div id="ovTable"></div>';
  renderOverviewTable();
}
/**
 * Desenha a tabela de alunos aplicando a busca e o filtro atuais.
 */
function renderOverviewTable(){
  var box=$('#ovTable');if(!box)return;
  var s=sem();
  if(!state.students.length){
    box.innerHTML='<div class="card empty"><h3>Nenhum aluno cadastrado</h3><p>Adicione seu primeiro aluno para começar a lançar notas e presenças.</p><button class="btn primary" data-action="student-new">Adicionar aluno</button></div>';
    return;
  }
  var q=ui.search.trim().toLowerCase();
  var filt=FILTERS.filter(function(f){return f.v===ui.filter;})[0]||FILTERS[0];
  var rows=sortedStudents().map(function(st){return {st:st,c:calc(st,s)};}).filter(function(r){
    return (!q||r.st.name.toLowerCase().indexOf(q)>=0)&&filt.f(r.c);
  });
  if(!rows.length){
    box.innerHTML='<div class="card empty"><h3>Nenhum aluno encontrado</h3><p>Altere a busca ou o filtro de situação.</p></div>';
    return;
  }
  box.innerHTML='<div class="rtable-wrap"><table class="rtable"><thead><tr><th>Aluno</th><th>Média atual</th><th>Frequência</th><th>O que falta para aprovar</th><th>Situação</th><th>Ficha</th></tr></thead><tbody>'+
    rows.map(function(r){
      var st=r.st,c=r.c;
      return '<tr data-student="'+esc(st.id)+'">'+
        '<td data-label="Aluno"><button class="link name" data-action="student-open" data-id="'+esc(st.id)+'">'+esc(st.name)+'</button>'+(st.contact?'<div class="sub">'+esc(st.contact)+'</div>':'')+'</td>'+
        '<td data-label="Média atual">'+cellR.avg(c)+'</td>'+
        '<td data-label="Frequência">'+cellR.att(c)+'</td>'+
        '<td data-label="Para aprovar">'+cellR.need(c)+'</td>'+
        '<td data-label="Situação">'+cellR.status(c)+'</td>'+
        '<td data-label="Ficha"><button class="btn sm" data-action="student-open" data-id="'+esc(st.id)+'">Abrir ficha</button></td></tr>';
    }).join('')+'</tbody></table></div>';
}

/* ==========================================================================
   8. ABA NOTAS
   Cadastro das avaliações (com pesos) e tabela para lançar notas.
   ========================================================================== */
/**
 * Monta a aba Notas (painel de avaliações + tabela de notas).
 */
function renderGradesView(){
  $('#view').innerHTML='<section class="card" id="evalPanel"></section><section class="card" id="gradeMatrix"></section>';
  renderEvalPanel();renderGradeMatrix();
}
/**
 * Desenha o painel para criar, renomear, ajustar peso e remover avaliações.
 */
function renderEvalPanel(){
  var s=sem();
  var totalW=s.evaluations.reduce(function(a,e){return a+e.weight;},0);
  var html='<h2>Avaliações de '+esc(s.name)+'</h2>'+
    '<p class="sub">O peso define quanto cada avaliação vale na média final. Com pesos iguais, a média é simples.</p>';
  if(!s.evaluations.length){
    html+='<p class="hint" style="margin:12px 0">Nenhuma avaliação ainda. Adicione abaixo (ex.: Prova 1, Trabalho).</p>';
  }
  html+=s.evaluations.map(function(e){
    return '<div class="eval-row">'+
      '<input class="in ev-name" data-ev="name" data-id="'+esc(e.id)+'" value="'+esc(e.name)+'" maxlength="40" aria-label="Nome da avaliação">'+
      '<label class="w">Peso <input class="in" data-ev="weight" data-id="'+esc(e.id)+'" value="'+decStr(e.weight)+'" inputmode="decimal" aria-label="Peso de '+esc(e.name)+'"></label>'+
      '<span class="pct" data-pct="'+esc(e.id)+'">'+(totalW>0?fmt(e.weight/totalW*100):'0')+'% da média</span>'+
      '<button class="btn danger sm" data-action="eval-del" data-id="'+esc(e.id)+'">Remover</button></div>';
  }).join('');
  html+='<form data-form="eval-add" class="inline-form" novalidate>'+
    '<label class="grow">Nova avaliação<input class="in" name="name" maxlength="40" placeholder="Ex.: Prova 3" autocomplete="off"></label>'+
    '<label>Peso<input class="in w-sm" name="weight" value="1" inputmode="decimal"></label>'+
    '<button class="btn primary" type="submit">Adicionar</button></form>';
  $('#evalPanel').innerHTML=html;
}
/**
 * Atualiza o "% da média" de cada avaliação quando um peso muda.
 */
function updatePcts(){
  var s=sem();var totalW=s.evaluations.reduce(function(a,e){return a+e.weight;},0);
  s.evaluations.forEach(function(e){
    var el=$('[data-pct="'+e.id+'"]');
    if(el)el.textContent=(totalW>0?fmt(e.weight/totalW*100):'0')+'% da média';
  });
}
/**
 * Desenha a tabela de notas: uma linha por aluno, uma coluna por avaliação.
 */
function renderGradeMatrix(){
  var box=$('#gradeMatrix');if(!box)return;
  var s=sem(),list=sortedStudents();
  if(!list.length){
    box.innerHTML='<div class="empty"><h3>Sem alunos para lançar notas</h3><p>Cadastre um aluno para começar.</p><button class="btn primary" data-action="student-new">Adicionar aluno</button></div>';return;
  }
  if(!s.evaluations.length){
    box.innerHTML='<div class="empty"><h3>Defina as avaliações primeiro</h3><p>Adicione ao menos uma avaliação no quadro acima para lançar notas.</p></div>';return;
  }
  var head='<tr><th class="sticky">Aluno</th>'+s.evaluations.map(function(e){
    return '<th class="c">'+esc(e.name)+'<div class="sub">peso '+decStr(e.weight)+'</div></th>';
  }).join('')+'<th>Média atual</th><th>O que falta para aprovar</th></tr>';
  var body=list.map(function(st){
    var c=calc(st,s);var g=isObj(st.grades[s.id])?st.grades[s.id]:{};
    return '<tr data-student="'+esc(st.id)+'"><th scope="row" class="sticky">'+nameBtn(st)+'</th>'+
      s.evaluations.map(function(e){
        var v=g[e.id];
        return '<td class="c"><input class="in grade-in" type="text" inputmode="decimal" autocomplete="off" data-grade data-student="'+esc(st.id)+'" data-eval="'+esc(e.id)+'" value="'+(typeof v==='number'?decStr(v):'')+'" placeholder="–" aria-label="Nota de '+esc(st.name)+' em '+esc(e.name)+'"></td>';
      }).join('')+
      '<td data-cell="avg">'+cellR.avg(c)+'</td><td data-cell="need">'+cellR.need(c)+'</td></tr>';
  }).join('');
  box.innerHTML='<h2>Notas</h2><p class="sub" style="margin-bottom:12px">Digite a nota (de 0 a '+fmt(s.maxGrade)+', aceita vírgula e até 3 casas decimais, ex.: 7,125) e pressione Enter ou saia do campo. Deixe vazio se a avaliação ainda não aconteceu.</p>'+
    '<div class="scroll"><table class="matrix"><thead>'+head+'</thead><tbody>'+body+'</tbody></table></div>';
}
/**
 * Chamada quando uma nota é digitada na aba Notas.
 * Valida (0 até a nota máxima), salva e atualiza só a linha do aluno.
 */
function onGradeChange(t){
  var s=sem();var st=findStudent(t.getAttribute('data-student'));var evId=t.getAttribute('data-eval');
  if(!st||!s.evaluations.some(function(e){return e.id===evId;}))return;
  if(!isObj(st.grades[s.id]))st.grades[s.id]={};
  var g=st.grades[s.id];
  var raw=t.value.trim();
  if(raw===''){delete g[evId];}
  else{
    var v=parseDec(raw);
    if(v==null||v>s.maxGrade+EPS){
      toast('Nota inválida. Digite um valor de 0 a '+fmt(s.maxGrade)+'.','err');
      t.value=typeof g[evId]==='number'?decStr(g[evId]):'';
      return;
    }
    g[evId]=Math.min(s.maxGrade,Math.round(v*1000)/1000);
  }
  t.value=typeof g[evId]==='number'?decStr(g[evId]):'';
  save();refreshRow(st.id);renderSummary();
}
/**
 * Chamada quando se edita nome ou peso de uma avaliação (valida e salva).
 */
function onEvalChange(t){
  var s=sem();var id=t.getAttribute('data-id');
  var ev=s.evaluations.filter(function(x){return x.id===id;})[0];if(!ev)return;
  if(t.getAttribute('data-ev')==='name'){
    var v=t.value.trim().replace(/\s+/g,' ');
    if(!v){toast('O nome da avaliação não pode ficar vazio.','err');t.value=ev.name;return;}
    ev.name=v.slice(0,40);t.value=ev.name;
  }else{
    var w=parseDec(t.value);
    if(w==null||w<0.01||w>1000){toast('Peso inválido. Use um número entre 0,01 e 1000.','err');t.value=decStr(ev.weight);return;}
    ev.weight=Math.round(w*1000)/1000;t.value=decStr(ev.weight);updatePcts();
  }
  save();renderGradeMatrix();renderSummary();
}

/* ==========================================================================
   9. ABA PRESENÇA
   Registro de aulas e botão de confirmar presença de cada aluno.
   ========================================================================== */
/**
 * Monta a aba Presença (painel de aulas + tabela).
 */
function renderAttView(){
  $('#view').innerHTML='<section class="card" id="classPanel"></section><section class="card" id="attMatrix"></section>';
  renderClassPanel();renderAttMatrix();
}
/**
 * Desenha o formulário para registrar uma nova aula.
 */
function renderClassPanel(){
  var s=sem();var lim=semLimits(s);
  $('#classPanel').innerHTML='<h2>Aulas de '+esc(s.name)+'</h2>'+
    '<p class="sub">'+s.classes.length+' '+plural(s.classes.length,'aula registrada','aulas registradas')+' de '+lim.total+' previstas. Para mudar o total previsto, use o botão Regras no topo.</p>'+
    '<form data-form="class-add" class="inline-form" novalidate>'+
    '<label class="w-date">Data<input class="in" type="date" name="date" value="'+todayISO()+'" required></label>'+
    '<label class="grow">Conteúdo (opcional)<input class="in" name="topic" maxlength="80" placeholder="Ex.: Equações do 2º grau" autocomplete="off"></label>'+
    '<button class="btn primary" type="submit">Registrar aula</button></form>'+
    '<p class="hint" style="margin-top:10px">Ao registrar uma aula, ninguém está confirmado ainda. Toque no botão de cada aluno presente para confirmar a presença; quem não for confirmado fica com falta.</p>';
}
/**
 * Traduz o valor de presença em aparência e texto:
 * 'P' = presença confirmada | 'N' = não conta | qualquer outro = falta.
 */
function attInfo(v){
  if(v==='P')return {cls:'p',txt:'✓',pill:'Presente',lab:'presença confirmada'};
  if(v==='N')return {cls:'n',txt:'–',pill:'Não conta',lab:'aula anterior à entrada do aluno, não conta'};
  return {cls:'f',txt:'✓',pill:'Falta',lab:'falta (presença não confirmada)'};
}
/**
 * Atualiza a aparência de um botão de presença da tabela.
 */
function setAttBtn(btn,v){
  var i=attInfo(v);
  btn.className='att-btn '+i.cls;btn.textContent=i.txt;
  btn.setAttribute('aria-label',btn.getAttribute('data-label')+': '+i.lab);
}
/**
 * Desenha a tabela de presença: faltas, frequência, situação e um botão por aula.
 */
function renderAttMatrix(){
  var box=$('#attMatrix');if(!box)return;
  var s=sem(),list=sortedStudents(),cls=sortedClasses(s);
  if(!list.length){
    box.innerHTML='<div class="empty"><h3>Sem alunos para registrar presença</h3><p>Cadastre um aluno para começar.</p><button class="btn primary" data-action="student-new">Adicionar aluno</button></div>';return;
  }
  if(!cls.length){
    box.innerHTML='<div class="empty"><h3>Nenhuma aula registrada</h3><p>Registre a primeira aula no quadro acima para marcar presenças.</p></div>';return;
  }
  var head='<tr><th class="sticky">Aluno</th><th>Faltas</th><th>Frequência</th><th>Situação</th>'+cls.map(function(cl){
    return '<th class="c"><div class="cls-date">'+fmtDate(cl.date)+'</div>'+
      '<div class="cls-topic" title="'+esc(cl.topic)+'">'+esc(cl.topic)+'</div>'+
      '<div class="cls-actions"><button data-action="class-allp" data-id="'+esc(cl.id)+'" title="Confirmar presença de todos" aria-label="Confirmar presença de todos em '+fmtDate(cl.date)+'">✓</button>'+
      '<button data-action="class-del" data-id="'+esc(cl.id)+'" title="Excluir aula" aria-label="Excluir aula de '+fmtDate(cl.date)+'">✕</button></div></th>';
  }).join('')+'</tr>';
  var body=list.map(function(st){
    var c=calc(st,s);var a=isObj(st.attendance[s.id])?st.attendance[s.id]:{};
    return '<tr data-student="'+esc(st.id)+'"><th scope="row" class="sticky">'+nameBtn(st)+'</th>'+
      '<td data-cell="abs">'+cellR.abs(c)+'</td><td data-cell="pct">'+cellR.pct(c)+'</td><td data-cell="status">'+cellR.status(c)+'</td>'+
      cls.map(function(cl){
        var inf=attInfo(a[cl.id]);
        var lab=esc(st.name)+' em '+fmtDate(cl.date);
        return '<td class="c"><button type="button" class="att-btn '+inf.cls+'" data-action="att-toggle" data-student="'+esc(st.id)+'" data-class="'+esc(cl.id)+'" data-label="'+lab+'" aria-label="'+lab+': '+inf.lab+'">'+inf.txt+'</button></td>';
      }).join('')+'</tr>';
  }).join('');
  box.innerHTML='<h2>Presença</h2>'+
    '<div class="scroll" style="margin-top:10px"><table class="matrix"><thead>'+head+'</thead><tbody>'+body+'</tbody></table></div>'+
    '<div class="legend"><span><b class="t-ok">✓</b> presença confirmada</span><span><b class="t-bad">✓</b> (pontilhado) não confirmado = falta</span><span><b>–</b> aula anterior à entrada do aluno (não conta)</span></div>';
}
/**
 * Alterna a presença de um aluno em uma aula (botão da aba Presença):
 * confirmada <-> falta. Aulas 'N' viram presença ao tocar.
 */
function toggleAtt(btn){
  var s=sem();var st=findStudent(btn.getAttribute('data-student'));var cid=btn.getAttribute('data-class');
  if(!st||!s.classes.some(function(c){return c.id===cid;}))return;
  if(!isObj(st.attendance[s.id]))st.attendance[s.id]={};
  var a=st.attendance[s.id];
  var next=a[cid]==='P'?null:'P';
  if(next)a[cid]=next;else delete a[cid];
  setAttBtn(btn,next);save();refreshRow(st.id);renderSummary();
}

/* ==========================================================================
   10. FICHA DO ALUNO E CADASTRO
   Janela com notas e presenças editáveis; formulário de aluno.
   ========================================================================== */
/**
 * HTML do selo de situação (Aprovado, Em risco...).
 */
function badgeHTML(c){var m=STATUS[c.status];return '<span class="badge '+m.cls+'">'+esc(c.label||m.label)+'</span>';}
/**
 * Resumo da nota na ficha: barra de progresso, média, pontos que faltam e nota necessária.
 */
function gradeSumHTML(c,s){
  if(!(c.totalW>0))return '<p class="hint" style="margin-top:10px">Este semestre não tem avaliações cadastradas.</p>';
  var maxPts=s.maxGrade;
  var reach=Math.min(maxPts,c.acc+(c.remW/c.totalW)*maxPts);
  var pAcc=Math.min(100,c.acc/maxPts*100),pReach=Math.min(100,reach/maxPts*100),pMark=Math.min(100,s.passAvg/maxPts*100);
  var miss=s.passAvg-c.acc;
  return '<div class="bar" role="img" aria-label="Pontos acumulados '+fmtC(c.acc)+' de '+fmt(s.passAvg)+' necessários"><div class="reach" style="width:'+pReach+'%"></div><div class="acc" style="width:'+pAcc+'%"></div><div class="mark" style="left:calc('+pMark+'% - 1px)"></div></div>'+
    '<div class="bar-legend"><span>0</span><span>marca amarela = mínimo ('+fmt(s.passAvg)+')</span><span>'+fmt(s.maxGrade)+'</span></div>'+
    '<div class="kv"><div>Média atual: <b>'+(c.curAvg==null?'—':fmtC(c.curAvg))+'</b></div>'+
    '<div>Pontos acumulados: <b>'+fmtC(c.acc)+'</b> de '+fmt(s.passAvg)+' necessários'+(miss>EPS?' — faltam <b>'+fmtUp(miss)+'</b>':' — meta atingida')+'</div>'+
    (c.remN>0?'<div>Ainda disponíveis nas '+c.remN+' '+plural(c.remN,'avaliação restante','avaliações restantes')+': '+fmtC(c.remW/c.totalW*maxPts)+' pontos</div>':'')+
    '<div class="'+gradeClass(c)+'"><b>Nota:</b> '+gradeNeedText(c)+'</div></div>';
}
/**
 * Resumo da presença na ficha: presenças, faltas e aulas restantes.
 */
function attSumHTML(c){
  return '<div class="kv"><div><b>Presenças:</b> '+c.P+(c.attPct!=null?' ('+fmtPct(c.attPct)+' de frequência)':'')+'</div>'+
    '<div class="'+(c.attFailed?'t-bad':'')+'"><b>Faltas:</b> '+c.F+(c.attFailed?' — acima do limite do semestre':'')+'</div>'+
    '<div class="sub">Aulas ainda por acontecer: '+c.remClasses+'</div></div>';
}
/**
 * Cartão de UM semestre na ficha do aluno, com notas e presenças editáveis.
 */
function semesterCard(st,s){
  var c=calc(st,s);var g=isObj(st.grades[s.id])?st.grades[s.id]:{};
  var a=isObj(st.attendance[s.id])?st.attendance[s.id]:{};
  var html='<div class="sem-card'+(s.id===state.currentSemId?' current':'')+'" data-semcard="'+esc(s.id)+'"><header><h3>Semestre '+esc(s.name)+(s.id===state.currentSemId?' <span class="sub">(atual)</span>':'')+'</h3>'+
    '<span data-role="badge">'+badgeHTML(c)+'</span></header>'+
    '<p class="sub">Média mínima '+fmt(s.passAvg)+' de '+fmt(s.maxGrade)+' · Frequência mínima '+fmt(s.minAtt)+'%</p>'+
    '<div data-role="gradesum">'+gradeSumHTML(c,s)+'</div>'+
    '<h4 class="sub-h">Notas (toque para editar)</h4>';
  if(s.evaluations.length){
    html+='<table class="mini"><thead><tr><th>Avaliação</th><th>Peso</th><th>Nota</th></tr></thead><tbody>'+
      s.evaluations.map(function(e){
        var v=g[e.id];
        return '<tr><td>'+esc(e.name)+'</td><td>'+decStr(e.weight)+'</td><td><input class="in grade-in" type="text" inputmode="decimal" autocomplete="off" data-mgrade data-sem="'+esc(s.id)+'" data-student="'+esc(st.id)+'" data-eval="'+esc(e.id)+'" value="'+(typeof v==='number'?decStr(v):'')+'" placeholder="–" aria-label="Nota de '+esc(st.name)+' em '+esc(e.name)+'"></td></tr>';
      }).join('')+'</tbody></table>';
  }else{
    html+='<p class="hint">Cadastre as avaliações na aba Notas para lançar notas.</p>';
  }
  html+='<h4 class="sub-h">Presença (toque para alterar)</h4><div data-role="attsum">'+attSumHTML(c)+'</div>';
  var cls=sortedClasses(s);
  if(cls.length){
    html+='<div class="att-list">'+cls.map(function(cl){
      var inf=attInfo(a[cl.id]);
      var lab=esc(st.name)+' em '+fmtDateY(cl.date);
      return '<div class="att-item"><div><b>'+fmtDateY(cl.date)+'</b>'+(cl.topic?' <span class="sub">'+esc(cl.topic)+'</span>':'')+'</div>'+
        '<button type="button" class="att-pill '+inf.cls+'" data-action="m-att-toggle" data-sem="'+esc(s.id)+'" data-student="'+esc(st.id)+'" data-class="'+esc(cl.id)+'" data-label="'+lab+'" aria-label="'+lab+': '+inf.lab+'">'+inf.pill+'</button></div>';
    }).join('')+'</div>';
  }else{
    html+='<p class="hint">Nenhuma aula registrada neste semestre. Registre aulas na aba Presença.</p>';
  }
  return html+'</div>';
}
/**
 * Atualiza selo e resumos de um cartão da ficha após uma edição (sem perder o foco).
 */
function refreshSemCard(st,s){
  var card=$('[data-semcard="'+s.id+'"]',dlg);if(!card)return;
  var c=calc(st,s);
  $('[data-role="badge"]',card).innerHTML=badgeHTML(c);
  $('[data-role="gradesum"]',card).innerHTML=gradeSumHTML(c,s);
  $('[data-role="attsum"]',card).innerHTML=attSumHTML(c);
}
/**
 * Depois de editar na ficha, atualiza o resumo do topo e a aba que está por trás.
 */
function afterModalEdit(){renderSummary();renderView();}
/**
 * Chamada quando uma nota é alterada dentro da ficha do aluno.
 */
function onModalGradeChange(t){
  var st=findStudent(t.getAttribute('data-student'));var s=findSem(t.getAttribute('data-sem'));var evId=t.getAttribute('data-eval');
  if(!st||!s||!s.evaluations.some(function(e){return e.id===evId;}))return;
  if(!isObj(st.grades[s.id]))st.grades[s.id]={};
  var g=st.grades[s.id];var raw=t.value.trim();
  if(raw===''){delete g[evId];}
  else{
    var v=parseDec(raw);
    if(v==null||v>s.maxGrade+EPS){
      toast('Nota inválida. Digite um valor de 0 a '+fmt(s.maxGrade)+'.','err');
      t.value=typeof g[evId]==='number'?decStr(g[evId]):'';
      return;
    }
    g[evId]=Math.min(s.maxGrade,Math.round(v*1000)/1000);
  }
  t.value=typeof g[evId]==='number'?decStr(g[evId]):'';
  save();refreshSemCard(st,s);afterModalEdit();
}
/**
 * Abre a ficha do aluno: dados de contato e um cartão por semestre.
 */
function openStudentDetail(id){
  var st=findStudent(id);if(!st)return;
  var cur=sem();
  var ordered=[cur].concat(state.semesters.filter(function(s){return s.id!==cur.id;}));
  openModal('<div class="modal-in"><div class="modal-head"><h2>'+esc(st.name)+'</h2><button class="icon-btn" data-action="close" aria-label="Fechar">✕</button></div>'+
    (st.contact?'<p><b>Contato:</b> '+esc(st.contact)+'</p>':'')+
    (st.notes?'<p style="margin:6px 0 0"><b>Observações:</b> '+esc(st.notes)+'</p>':'')+
    '<div style="margin-top:14px">'+ordered.map(function(s){return semesterCard(st,s);}).join('')+'</div>'+
    '<div class="modal-foot"><button class="btn danger spacer" data-action="student-del" data-id="'+esc(st.id)+'">Excluir aluno</button>'+
    '<button class="btn" data-action="student-edit" data-id="'+esc(st.id)+'">Editar dados</button>'+
    '<button class="btn primary" data-action="close">Fechar</button></div></div>');
}
/**
 * Abre o formulário de novo aluno ou de edição (se receber um id).
 */
function openStudentForm(id){
  var st=id?findStudent(id):null;
  openModal('<div class="modal-in"><div class="modal-head"><h2>'+(st?'Editar aluno':'Novo aluno')+'</h2><button class="icon-btn" data-action="close" aria-label="Fechar">✕</button></div>'+
    '<form data-form="student" data-id="'+(st?esc(st.id):'')+'" novalidate>'+
    '<label class="field"><span>Nome completo *</span><input class="in" name="name" maxlength="80" autofocus autocomplete="off" value="'+esc(st?st.name:'')+'"></label>'+
    '<label class="field"><span>Contato (telefone ou e-mail)</span><input class="in" name="contact" maxlength="80" autocomplete="off" value="'+esc(st?st.contact:'')+'"></label>'+
    '<label class="field"><span>Observações</span><textarea class="in" name="notes" rows="3" maxlength="500">'+esc(st?st.notes:'')+'</textarea></label>'+
    '<p class="form-err" role="alert"></p>'+
    '<div class="modal-foot">'+
    (st?'<button type="button" class="btn" data-action="student-open" data-id="'+esc(st.id)+'">Voltar</button>':'<button type="button" class="btn" data-action="close">Cancelar</button>')+
    '<button type="submit" class="btn primary" data-more="0">Salvar</button>'+
    (st?'':'<button type="submit" class="btn" data-more="1">Salvar e adicionar outro</button>')+
    '</div></form></div>');
}
/**
 * Valida e salva o formulário de aluno.
 * Um aluno novo recebe 'N' nas aulas já existentes (elas não contam como falta para ele).
 */
function submitStudent(f,submitter){
  var fd=new FormData(f);
  var name=String(fd.get('name')||'').trim().replace(/\s+/g,' ');
  var contact=String(fd.get('contact')||'').trim();
  var notes=String(fd.get('notes')||'').trim();
  var id=f.getAttribute('data-id');
  if(!name){showFormErr(f,'Digite o nome do aluno.');return;}
  var dup=state.students.some(function(x){return x.id!==id&&x.name.toLowerCase()===name.toLowerCase();});
  if(dup){showFormErr(f,'Já existe um aluno com este nome. Acrescente o sobrenome ou outra informação para diferenciar.');return;}
  if(id){
    var st=findStudent(id);if(!st)return;
    st.name=name;st.contact=contact;st.notes=notes;
    save();renderAll();openStudentDetail(id);toast('Dados atualizados.');
  }else{
    var nst={id:uid(),name:name,contact:contact,notes:notes,grades:{},attendance:{}};
    state.semesters.forEach(function(sm){
      if(sm.classes.length){nst.attendance[sm.id]={};sm.classes.forEach(function(cl){nst.attendance[sm.id][cl.id]='N';});}
    });
    state.students.push(nst);
    save();renderAll();
    var more=submitter&&submitter.getAttribute('data-more')==='1';
    if(more){openStudentForm(null);toast('"'+name+'" adicionado. Digite o próximo.');}
    else{dlg.close();toast('"'+name+'" adicionado.');}
  }
}

/* ==========================================================================
   11. SEMESTRES
   Criar semestre e editar as regras (média, frequência, aulas).
   ========================================================================== */
/**
 * Sugere o nome do próximo semestre (2026.1 -> 2026.2 -> 2027.1).
 */
function nextSemName(){
  var m=/^(\d{4})\.([12])$/.exec(sem().name);
  if(!m)return '';
  return m[2]==='1'?m[1]+'.2':(parseInt(m[1],10)+1)+'.1';
}
/**
 * Abre o formulário de novo semestre.
 */
function openSemNew(){
  openModal('<div class="modal-in"><div class="modal-head"><h2>Novo semestre</h2><button class="icon-btn" data-action="close" aria-label="Fechar">✕</button></div>'+
    '<form data-form="sem-new" novalidate>'+
    '<label class="field"><span>Nome do semestre *</span><input class="in" name="name" maxlength="40" autofocus autocomplete="off" placeholder="Ex.: 2026.2" value="'+esc(nextSemName())+'"></label>'+
    '<label class="check"><input type="checkbox" name="copy" checked><span>Copiar avaliações e regras do semestre atual (as notas e presenças começam zeradas)</span></label>'+
    '<p class="form-err" role="alert"></p>'+
    '<div class="modal-foot"><button type="button" class="btn" data-action="close">Cancelar</button><button type="submit" class="btn primary">Criar semestre</button></div></form></div>');
}
/**
 * Verifica se já existe outro semestre com esse nome.
 */
function semNameTaken(name,exceptId){
  return state.semesters.some(function(s){return s.id!==exceptId&&s.name.toLowerCase()===name.toLowerCase();});
}
/**
 * Cria o semestre (copiando regras do atual, se marcado) e passa a usá-lo.
 */
function submitSemNew(f){
  var fd=new FormData(f);var name=String(fd.get('name')||'').trim().replace(/\s+/g,' ');
  if(!name){showFormErr(f,'Digite o nome do semestre.');return;}
  if(semNameTaken(name,null)){showFormErr(f,'Já existe um semestre com este nome.');return;}
  var s=newSemester(name,fd.get('copy')?sem():null);
  state.semesters.push(s);state.currentSemId=s.id;
  save();dlg.close();renderAll();toast('Semestre '+name+' criado.');
}
/**
 * Abre o formulário com as regras do semestre atual.
 */
function openSemEdit(){
  var s=sem();
  openModal('<div class="modal-in"><div class="modal-head"><h2>Regras do semestre</h2><button class="icon-btn" data-action="close" aria-label="Fechar">✕</button></div>'+
    '<form data-form="sem-edit" novalidate>'+
    '<label class="field"><span>Nome do semestre *</span><input class="in" name="name" maxlength="40" autocomplete="off" value="'+esc(s.name)+'"></label>'+
    '<div class="grid2">'+
    '<label class="field"><span>Média mínima para aprovação</span><input class="in" name="pass" inputmode="decimal" value="'+decStr(s.passAvg)+'"></label>'+
    '<label class="field"><span>Nota máxima</span><input class="in" name="max" inputmode="decimal" value="'+decStr(s.maxGrade)+'"></label>'+
    '<label class="field"><span>Frequência mínima (%)</span><input class="in" name="att" inputmode="decimal" value="'+decStr(s.minAtt)+'"></label>'+
    '<label class="field"><span>Total de aulas previstas</span><input class="in" name="total" inputmode="numeric" value="'+s.totalClasses+'"></label>'+
    '</div>'+
    '<p class="hint">O limite de faltas é calculado com o total de aulas previstas e a frequência mínima.</p>'+
    '<p class="form-err" role="alert"></p>'+
    '<div class="modal-foot"><button type="button" class="btn danger spacer" data-action="sem-del"'+(state.semesters.length<2?' disabled title="É preciso manter ao menos um semestre"':'')+'>Excluir semestre</button>'+
    '<button type="button" class="btn" data-action="close">Cancelar</button><button type="submit" class="btn primary">Salvar regras</button></div></form></div>');
}
/**
 * Valida e salva as regras: média mínima, nota máxima, frequência mínima e total de aulas.
 */
function submitSemEdit(f){
  var s=sem();var fd=new FormData(f);
  var name=String(fd.get('name')||'').trim().replace(/\s+/g,' ');
  var pass=parseDec(fd.get('pass')),max=parseDec(fd.get('max')),att=parseDec(fd.get('att')),total=parseDec(fd.get('total'));
  if(!name){showFormErr(f,'Digite o nome do semestre.');return;}
  if(semNameTaken(name,s.id)){showFormErr(f,'Já existe um semestre com este nome.');return;}
  if(max==null||max<=0||max>1000){showFormErr(f,'A nota máxima deve ser um número maior que zero.');return;}
  if(pass==null||pass<=0||pass>max){showFormErr(f,'A média mínima deve ser maior que zero e não pode passar da nota máxima.');return;}
  if(att==null||att>100){showFormErr(f,'A frequência mínima deve estar entre 0 e 100.');return;}
  if(total==null||total<1||total>1000||Math.floor(total)!==total){showFormErr(f,'O total de aulas deve ser um número inteiro entre 1 e 1000.');return;}
  var tooHigh=state.students.some(function(st){
    var g=st.grades[s.id];if(!isObj(g))return false;
    return Object.keys(g).some(function(k){return g[k]>max+EPS;});
  });
  if(tooHigh){showFormErr(f,'Existem notas lançadas maiores que a nova nota máxima. Corrija essas notas antes.');return;}
  s.name=name;s.passAvg=pass;s.maxGrade=max;s.minAtt=att;s.totalClasses=total;
  save();dlg.close();renderAll();toast('Regras salvas.');
}

/* ==========================================================================
   12. BACKUP
   Exportar e restaurar os dados em texto (JSON).
   ========================================================================== */
/**
 * Abre a janela de backup (texto para copiar e campo para restaurar).
 */
function openBackup(){
  openModal('<div class="modal-in"><div class="modal-head"><h2>Backup dos dados</h2><button class="icon-btn" data-action="close" aria-label="Fechar">✕</button></div>'+
    '<p class="sub">Seus dados ficam salvos neste navegador, neste aparelho. Copie o texto abaixo e guarde em um arquivo seu (bloco de notas, e-mail para você mesmo) como cópia de segurança.</p>'+
    '<textarea id="bkOut" class="in mono" rows="6" readonly style="margin-top:10px">'+esc(JSON.stringify(state))+'</textarea>'+
    '<div class="row"><button class="btn primary" data-action="copy-backup">Copiar backup</button></div>'+
    '<hr><h3>Restaurar de um backup</h3>'+
    '<p class="sub" style="margin:4px 0 10px">Cole o texto do backup abaixo. Isso substitui todos os dados atuais.</p>'+
    '<textarea id="bkIn" class="in mono" rows="5" placeholder="Cole o backup aqui"></textarea>'+
    '<p class="form-err" id="bkErr" role="alert"></p>'+
    '<div class="modal-foot"><button class="btn" data-action="close">Fechar</button><button class="btn danger-solid" data-action="restore-backup">Restaurar</button></div></div>');
}
/**
 * Copia o texto do backup para a área de transferência.
 */
function copyBackup(){
  var ta=$('#bkOut');if(!ta)return;
  function fallback(){
    try{ta.focus();ta.select();var ok=document.execCommand('copy');toast(ok?'Backup copiado.':'Selecione o texto e copie manualmente.',ok?'':'err');}
    catch(e){toast('Selecione o texto e copie manualmente.','err');}
  }
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(ta.value).then(function(){toast('Backup copiado.');},fallback);
  }else fallback();
}
/**
 * Restaura os dados a partir do texto colado. Valida com sanitize() e pede confirmação
 * antes de substituir tudo.
 */
async function restoreBackup(){
  var ta=$('#bkIn'),err=$('#bkErr');if(!ta)return;
  var txt=ta.value.trim();
  if(!txt){err.textContent='Cole o texto do backup no campo acima.';return;}
  var parsed=null;
  try{parsed=sanitize(JSON.parse(txt));}catch(e){parsed=null;}
  if(!parsed){err.textContent='Este texto não parece um backup válido. Confira se copiou tudo.';return;}
  var ok=await confirmBox('Substituir todos os dados atuais pelo backup? Esta ação não pode ser desfeita.','Substituir');
  if(!ok)return;
  state=parsed;save();
  if(dlg.open)dlg.close();
  renderAll();toast('Backup restaurado.');
}

/* ==========================================================================
   13. EVENTOS
   Escuta cliques, digitação e envio de formulários (delegação de eventos).
   ========================================================================== */
/* CLIQUES: um único ouvinte trata abas e todos os botões com data-action. */
document.addEventListener('click',async function(e){
  /* Troca de aba. */
  var tab=e.target.closest('[data-tab]');
  if(tab){ui.tab=tab.getAttribute('data-tab');renderTabs();renderView();return;}
  /* Botões com data-action (o valor indica o que fazer). */
  var el=e.target.closest('[data-action]');if(!el||el.disabled)return;
  var a=el.getAttribute('data-action'),id=el.getAttribute('data-id');
  try{
  /* Cada 'case' abaixo é uma ação possível de botão. */
  switch(a){
    /* Fecha a janela principal. */
    case 'close':dlg.close();break;
    /* Abre o formulário de novo aluno. */
    case 'student-new':openStudentForm(null);break;
    /* Abre a ficha do aluno. */
    case 'student-open':openStudentDetail(id);break;
    /* Edita nome, contato e observações. */
    case 'student-edit':openStudentForm(id);break;
    /* Exclui o aluno (com confirmação). */
    case 'student-del':{
      var st=findStudent(id);if(!st)break;
      if(await confirmBox('Excluir "'+st.name+'"? Todas as notas e presenças deste aluno serão apagadas.','Excluir aluno')){
        state.students=state.students.filter(function(x){return x.id!==id;});
        save();if(dlg.open)dlg.close();renderAll();toast('Aluno excluído.');
      }
      break;
    }
    /* Abre o formulário de novo semestre. */
    case 'sem-new':openSemNew();break;
    /* Abre as regras do semestre. */
    case 'sem-edit':openSemEdit();break;
    /* Exclui o semestre atual e os dados dele (com confirmação). */
    case 'sem-del':{
      if(state.semesters.length<2){toast('É preciso manter ao menos um semestre.','err');break;}
      var s=sem();
      if(await confirmBox('Excluir o semestre '+s.name+'? Todas as avaliações, notas e presenças dele serão apagadas.','Excluir semestre')){
        state.semesters=state.semesters.filter(function(x){return x.id!==s.id;});
        state.students.forEach(function(stu){delete stu.grades[s.id];delete stu.attendance[s.id];});
        state.currentSemId=state.semesters[0].id;
        save();if(dlg.open)dlg.close();renderAll();toast('Semestre excluído.');
      }
      break;
    }
    /* Abre a janela de backup. */
    case 'backup':openBackup();break;
    /* Copia o backup. */
    case 'copy-backup':copyBackup();break;
    /* Restaura o backup colado. */
    case 'restore-backup':await restoreBackup();break;
    /* Remove uma avaliação e as notas lançadas nela. */
    case 'eval-del':{
      var sm=sem();var ev=sm.evaluations.filter(function(x){return x.id===id;})[0];if(!ev)break;
      if(await confirmBox('Remover a avaliação "'+ev.name+'"? As notas lançadas nela serão apagadas.','Remover')){
        sm.evaluations=sm.evaluations.filter(function(x){return x.id!==id;});
        state.students.forEach(function(stu){if(isObj(stu.grades[sm.id]))delete stu.grades[sm.id][id];});
        save();renderEvalPanel();renderGradeMatrix();renderSummary();toast('Avaliação removida.');
      }
      break;
    }
    /* Exclui uma aula e as presenças dela. */
    case 'class-del':{
      var sc=sem();var cl=sc.classes.filter(function(x){return x.id===id;})[0];if(!cl)break;
      if(await confirmBox('Excluir a aula de '+fmtDate(cl.date)+'? As presenças e faltas dessa aula serão apagadas.','Excluir aula')){
        sc.classes=sc.classes.filter(function(x){return x.id!==id;});
        state.students.forEach(function(stu){if(isObj(stu.attendance[sc.id]))delete stu.attendance[sc.id][id];});
        save();renderClassPanel();renderAttMatrix();renderSummary();toast('Aula excluída.');
      }
      break;
    }
    /* Confirma a presença de todos os alunos na aula. */
    case 'class-allp':{
      var sa=sem();var cls=sa.classes.filter(function(x){return x.id===id;})[0];if(!cls)break;
      state.students.forEach(function(stu){
        if(!isObj(stu.attendance[sa.id]))stu.attendance[sa.id]={};
        if(stu.attendance[sa.id][id]!=='N')stu.attendance[sa.id][id]='P';
      });
      save();renderAttMatrix();renderSummary();toast('Presença confirmada para todos.');
      break;
    }
    /* Alterna presença na tabela da aba Presença. */
    case 'att-toggle':toggleAtt(el);break;
    /* Alterna presença dentro da ficha do aluno. */
    case 'm-att-toggle':{
      var st2=findStudent(el.getAttribute('data-student'));var s2=findSem(el.getAttribute('data-sem'));var cid2=el.getAttribute('data-class');
      if(!st2||!s2||!s2.classes.some(function(x){return x.id===cid2;}))break;
      if(!isObj(st2.attendance[s2.id]))st2.attendance[s2.id]={};
      var a2=st2.attendance[s2.id];
      var nx2=a2[cid2]==='P'?null:'P';
      if(nx2)a2[cid2]='P';else delete a2[cid2];
      var inf2=attInfo(nx2);
      el.className='att-pill '+inf2.cls;el.textContent=inf2.pill;
      el.setAttribute('aria-label',el.getAttribute('data-label')+': '+inf2.lab);
      save();refreshSemCard(st2,s2);afterModalEdit();
      break;
    }
  }
  }catch(err){console.error(err);toast('Algo deu errado. Tente novamente.','err');}
});

/* ALTERAÇÃO DE CAMPOS (ao sair do campo ou pressionar Enter): notas, avaliações, semestre e filtro. */
document.addEventListener('change',function(e){
  var t=e.target;
  if(t.matches&&t.matches('input[data-grade]')){onGradeChange(t);return;}
  if(t.matches&&t.matches('input[data-mgrade]')){onModalGradeChange(t);return;}
  if(t.matches&&t.matches('[data-ev]')){onEvalChange(t);return;}
  if(t.id==='semSelect'){state.currentSemId=t.value;save();renderAll();return;}
  if(t.id==='ovFilter'){ui.filter=t.value;renderOverviewTable();}
});
/* DIGITAÇÃO: a busca de alunos filtra a tabela enquanto se digita. */
document.addEventListener('input',function(e){
  if(e.target.id==='ovSearch'){ui.search=e.target.value;renderOverviewTable();}
});
/* ENTER na tabela de notas: salva e desce para o aluno seguinte, na mesma avaliação. */
document.addEventListener('keydown',function(e){
  var t=e.target;
  if(e.key==='Enter'&&t.matches&&t.matches('input[data-grade]')){
    e.preventDefault();
    var inputs=$$('input[data-grade][data-eval="'+t.getAttribute('data-eval')+'"]');
    var nx=inputs[inputs.indexOf(t)+1];
    if(nx){nx.focus();nx.select();}else{t.blur();}
  }
});
/* ENTER na ficha do aluno: salva e vai para a próxima nota do mesmo semestre. */
document.addEventListener('keydown',function(e){
  var t=e.target;
  if(e.key==='Enter'&&t.matches&&t.matches('input[data-mgrade]')){
    e.preventDefault();
    var list=$$('input[data-mgrade]',dlg).filter(function(x){return x.getAttribute('data-sem')===t.getAttribute('data-sem');});
    var nx=list[list.indexOf(t)+1];
    if(nx){nx.focus();nx.select();}else{t.blur();}
  }
});
/* ENVIO DE FORMULÁRIOS (data-form): aluno, semestre, avaliação e aula. */
document.addEventListener('submit',function(e){
  var f=e.target;var type=f.getAttribute&&f.getAttribute('data-form');
  if(!type)return;
  e.preventDefault();
  if(type==='student')submitStudent(f,e.submitter);
  else if(type==='sem-new')submitSemNew(f);
  else if(type==='sem-edit')submitSemEdit(f);
  else if(type==='eval-add'){
    var fd=new FormData(f);var name=String(fd.get('name')||'').trim().replace(/\s+/g,' ');
    var w=parseDec(fd.get('weight'));
    if(!name){toast('Digite o nome da avaliação.','err');return;}
    if(w==null||w<0.01||w>1000){toast('Peso inválido. Use um número entre 0,01 e 1000.','err');return;}
    sem().evaluations.push({id:uid(),name:name.slice(0,40),weight:Math.round(w*1000)/1000});
    save();renderEvalPanel();renderGradeMatrix();renderSummary();
    var inp=$('#evalPanel input[name="name"]');if(inp)inp.focus();
  }
  else if(type==='class-add'){
    var fd2=new FormData(f);var date=String(fd2.get('date')||'');var topic=String(fd2.get('topic')||'').trim();
    if(!validISO(date)){toast('Informe uma data válida para a aula.','err');return;}
    var s=sem();var cl={id:uid(),date:date,topic:topic.slice(0,80)};
    s.classes.push(cl);
    save();renderClassPanel();renderAttMatrix();renderSummary();
    if(s.classes.length>s.totalClasses)toast('Aula registrada. O total de aulas passou do previsto e foi ajustado automaticamente.');
    else toast('Aula registrada. Confirme a presença dos alunos que vieram.');
  }
});

/* INICIALIZAÇÃO: desenha a tela pela primeira vez. */
renderAll();
})();
