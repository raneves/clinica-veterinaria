// Listas de apoio do atendimento clínico (RF-04 a RF-28) e dos catálogos (RF-17, RF-41, RF-42).
// São criadas no db.json na primeira execução, sem sobrescrever o que já existe. Depois, edite pelo sistema
// (Administração > Listas e faixas / Catálogo de medicamentos / Clínicas) ou direto no db.json.

const DOMINIOS = {
  tiposAtendimento: ['Primeira consulta', 'Retorno', 'Nova consulta'],
  tiposEvolucao: ['Aguda', 'Crônica', 'Progressiva', 'Intermitente', 'Recidivante'],
  respostasTratamento: ['Sem tratamento prévio', 'Melhorou', 'Sem alteração', 'Piorou'],
  ambientes: ['Casa', 'Apartamento', 'Casa com quintal', 'Sítio ou chácara', 'Canil ou gatil', 'Outro'],
  acessosRua: ['Não', 'Sim, supervisionado', 'Sim, livre'],
  alimentacoes: ['Ração seca', 'Ração úmida', 'Alimentação natural', 'Comida caseira', 'Mista', 'Pastagem / volumoso'],
  // RF-08 D / RF-60: anamnese por sistemas (9 itens; com A=4, B=6 e C=3 somam os 22 itens do RF-08). Editável em Listas e faixas.
  sistemasAnamnese: [
    'Digestório', 'Respiratório', 'Cardiovascular', 'Urinário', 'Reprodutor', 'Pele e anexos', 'Musculoesquelético',
    'Neurológico', 'Oftálmico',
  ],
  // RF-10, RF-11 e RF-12: motivos para "não foi possível avaliar" (proposta do analista, Pendências do requisito)
  motivosNaoAvaliado: ['Animal agressivo', 'Dor', 'Risco para o animal', 'Falta de equipamento', 'Outro'],
  // RNF-14: limites do que é possível medir (erro de digitação), não a faixa normal da espécie. Largos para caber de ave a bovino.
  limitesPlausiveis: {
    fc: { min: 10, max: 1000 }, fr: { min: 1, max: 500 }, temp: { min: 15, max: 45 }, tpc: { min: 0, max: 20 },
  },
  // RF-54: vínculo dos outros responsáveis do animal
  vinculosResponsavel: ['Tutor', 'Familiar', 'Cuidador', 'ONG ou prefeitura', 'Outro'],
  // RF-12 e RF-42: estado nutricional ↔ ECC (cães e gatos). Outras espécies não têm correspondência automática.
  tabelaEcc: [
    { estado: 'Caquético', min: 1, max: 1 }, { estado: 'Magro', min: 2, max: 3 }, { estado: 'Normal', min: 4, max: 5 },
    { estado: 'Sobrepeso', min: 6, max: 7 }, { estado: 'Obeso', min: 8, max: 8 }, { estado: 'Obeso mórbido', min: 9, max: 9 },
  ],
  // RF-55: situação de cada exame solicitado
  situacoesExame: ['Solicitado', 'Realizado', 'Resultado disponível', 'Cancelado'],
  // RF-56: situações da agenda
  situacoesAgenda: ['A agendar', 'Agendado', 'Avisado', 'Confirmado', 'Remarcar', 'Compareceu', 'Faltou', 'Cancelado'],
  // RF-11: exame físico por sistemas (15 itens da ficha atual)
  sistemasExame: [
    'Estado geral', 'Pele e anexos', 'Linfonodos', 'Olhos', 'Ouvidos', 'Cavidade oral', 'Sistema respiratório',
    'Sistema cardiovascular', 'Sistema digestório e abdome', 'Sistema urinário', 'Sistema reprodutor e glândulas mamárias',
    'Sistema musculoesquelético', 'Sistema nervoso', 'Sistema endócrino', 'Região perineal e anal',
  ],
  // RF-12
  parametrosClinicos: [
    { campo: 'pulso', rotulo: 'Pulso arterial', opcoes: ['Normal', 'Regular', 'Irregular', 'Filiforme', 'Fraco'] },
    { campo: 'hidratacao', rotulo: 'Hidratação', opcoes: ['Hidratado', 'Desidratado'] },
    { campo: 'mucosas', rotulo: 'Mucosas', opcoes: ['Rósea', 'Pálida', 'Congesta', 'Ictérica', 'Cianótica', 'Hiperêmica'] },
    { campo: 'consciencia', rotulo: 'Nível de consciência', opcoes: ['Alerta', 'Deprimido', 'Estupor', 'Coma'] },
    { campo: 'comportamento', rotulo: 'Comportamento', opcoes: ['Dócil', 'Inquieto', 'Medroso', 'Agressivo', 'Incontrolável'] },
    { campo: 'ectoparasitas', rotulo: 'Ectoparasitas', opcoes: ['Não', 'Sim'] },
    { campo: 'estadoNutricional', rotulo: 'Estado nutricional', opcoes: ['Caquético', 'Magro', 'Normal', 'Sobrepeso', 'Obeso', 'Obeso mórbido'] },
  ],
  prognosticos: ['Favorável', 'Reservado', 'Desfavorável', 'Grave'],
  // RF-15
  tiposProcedimento: [
    { valor: 'medicamento', rotulo: 'Medicamento aplicado' },
    { valor: 'coleta', rotulo: 'Coleta de material biológico' },
    { valor: 'ferida', rotulo: 'Manejo de ferida' },
  ],
  materiaisColeta: [
    'Sangue venoso', 'Sangue arterial', 'Fezes', 'Urina', 'Raspado cutâneo', 'Aspirado celular', 'Secreção otológica',
    'Secreção oftálmica', 'Secreção vaginal', 'Secreção prepucial', 'Secreção de ferida',
  ],
  formasColeta: [
    'Venopunção', 'Punção arterial', 'Cistocentese', 'Sondagem uretral', 'Micção espontânea', 'Coleta espontânea', 'Swab',
    'Raspado', 'Punção aspirativa por agulha fina (PAAF)', 'Outra',
  ],
  // RF-16 e RF-18
  apresentacoes: [
    'Comprimido', 'Cápsula', 'Suspensão oral', 'Solução oral', 'Solução injetável', 'Pomada', 'Creme', 'Colírio',
    'Solução otológica', 'Spray', 'Xampu',
  ],
  unidadesConcentracao: ['mg/mL', 'mg/comprimido', 'mg/cápsula', 'mg/g', 'UI/mL', '%'],
  unidadesDose: ['mg/kg', 'mL/kg', 'UI/kg', 'mcg/kg', 'mg/animal', 'comprimido/animal', 'gota/olho', 'aplicação'],
  frequencias: ['SID (1x ao dia)', 'BID (12/12 h)', 'TID (8/8 h)', 'QID (6/6 h)', 'A cada 48 h', 'Semanal', 'Dose única'],
  vias: ['VO', 'IV', 'IM', 'SC', 'Tópica', 'Otológica', 'Oftálmica', 'Retal', 'Inalatória'],
  // RF-24, RF-25, RF-26
  adesoes: ['Total', 'Parcial', 'Não aderiu'],
  gravidades: ['Leve', 'Moderada', 'Grave'],
  desfechosCaso: ['Curado', 'Melhorou', 'Estável', 'Piorou', 'Óbito', 'Eutanásia', 'Encaminhado', 'Perda de seguimento'],
  // RF-07
  origens: ['Indicação', 'Redes sociais', 'Site', 'Retorno', 'Encaminhamento', 'Outro'],
};

const PELAGENS = ['Preta', 'Branca', 'Caramelo', 'Marrom', 'Cinza', 'Creme', 'Dourada', 'Tigrada', 'Bicolor', 'Tricolor', 'Malhada', 'Rajada', 'Outra'];

const DIAGNOSTICOS = [
  'Gastroenterite aguda', 'Otite externa', 'Dermatite alérgica', 'Dermatite atópica', 'Piodermite', 'Doença periodontal',
  'Cistite', 'Doença renal crônica', 'Insuficiência cardíaca congestiva', 'Doença do trato urinário inferior felino',
  'Erliquiose', 'Babesiose', 'Parvovirose', 'Cinomose', 'Traqueobronquite infecciosa', 'Fratura', 'Ferida traumática',
  'Obesidade', 'Diabetes mellitus', 'Hipotireoidismo', 'Neoplasia (a esclarecer)', 'Check-up / animal hígido',
];

// RF-04: exames que podem ser vinculados ao atendimento (lista editável por professor, médico-veterinário e RT)
const EXAMES = [
  ['Hemograma', 'Laboratorial'], ['Bioquímica sérica', 'Laboratorial'], ['Urinálise', 'Laboratorial'],
  ['Exame de fezes (coproparasitológico)', 'Laboratorial'], ['Urocultura', 'Laboratorial'], ['Sorologia', 'Laboratorial'],
  ['Teste molecular (PCR)', 'Laboratorial'], ['Análise de líquidos cavitários', 'Laboratorial'], ['Citologia', 'Laboratorial'],
  ['Biópsia / histopatológico', 'Laboratorial'], ['Cultura fúngica', 'Laboratorial'], ['Tricograma', 'Dermatológico'],
  ['Raspado cutâneo', 'Dermatológico'], ['Ultrassonografia', 'Imagem'], ['Radiografia', 'Imagem'], ['Tomografia', 'Imagem'],
  ['Ressonância magnética', 'Imagem'], ['Endoscopia', 'Imagem'], ['Eletrocardiograma', 'Cardiológico'],
  ['Ecocardiograma', 'Cardiológico'], ['Pressão arterial', 'Cardiológico'], ['Exame oftalmológico', 'Oftalmológico'],
];

// RF-17: catálogo inicial (nomes genéricos). Concentração em número + unidade, para o cálculo do RF-18.
const MEDICAMENTOS = [
  ['Omeprazol 20 mg', 'Omeprazol', 'Protetor gástrico', 'Cápsula', 20, 'mg/cápsula', false],
  ['Dipirona sódica 500 mg/mL', 'Dipirona', 'Analgésico e antitérmico', 'Solução injetável', 500, 'mg/mL', false],
  ['Meloxicam 2 mg/mL', 'Meloxicam', 'Anti-inflamatório não esteroidal', 'Solução injetável', 2, 'mg/mL', false],
  ['Amoxicilina + clavulanato 250 mg', 'Amoxicilina + ácido clavulânico', 'Antibiótico', 'Comprimido', 250, 'mg/comprimido', false],
  ['Metronidazol 250 mg', 'Metronidazol', 'Antibiótico e antiprotozoário', 'Comprimido', 250, 'mg/comprimido', false],
  ['Citrato de maropitant 10 mg/mL', 'Maropitant', 'Antiemético', 'Solução injetável', 10, 'mg/mL', false],
  ['Ondansetrona 2 mg/mL', 'Ondansetrona', 'Antiemético', 'Solução injetável', 2, 'mg/mL', false],
  ['Prednisolona 20 mg', 'Prednisolona', 'Corticosteroide', 'Comprimido', 20, 'mg/comprimido', false],
  ['Cloridrato de tramadol 50 mg/mL', 'Tramadol', 'Analgésico opioide', 'Solução injetável', 50, 'mg/mL', true],
  ['Fenobarbital 100 mg', 'Fenobarbital', 'Anticonvulsivante', 'Comprimido', 100, 'mg/comprimido', true],
  ['Gabapentina 100 mg', 'Gabapentina', 'Analgésico e anticonvulsivante', 'Cápsula', 100, 'mg/cápsula', true],
  ['Cetamina 100 mg/mL', 'Cetamina', 'Anestésico dissociativo', 'Solução injetável', 100, 'mg/mL', true],
];

// RF-41: clínicas do piloto. As que já existem só ganham os campos novos; os nomes não são alterados.
const CLINICAS = [
  { id: 'lda', sigla: 'LDA', nome: 'Clínica-Escola Londrina', ies: 'Unopar', logradouro: 'Rua Capri, 130', cidade: 'Londrina', uf: 'PR' },
  { id: 'apg', sigla: 'APG', nome: 'Clínica-Escola Arapongas', ies: 'Unopar', logradouro: '', cidade: 'Arapongas', uf: 'PR' },
  { id: 'cbe', sigla: 'CBE', nome: 'Clínica-Escola Cambé', ies: 'Unopar', logradouro: '', cidade: 'Cambé', uf: 'PR' },
  { id: 'cgr', sigla: 'CGR', nome: 'Clínica-Escola Campo Grande', ies: 'UNIDERP', logradouro: '', cidade: 'Campo Grande', uf: 'MS' },
  { id: 'cba', sigla: 'CBA', nome: 'Clínica-Escola Cuiabá', ies: 'UNIC', logradouro: '', cidade: 'Cuiabá', uf: 'MT' },
];

// Ajustes conforme a planilha de requisitos (v.07.dez.2026). Aplicados uma vez (config.ajustesPlanilha), sem apagar nada.
const PLANILHA = {
  versao: '2026-12-07',
  // RF-02: canino, felino, equino, ovino, caprino, bovino e não convencional ("Ruminante" é desativado se nenhum animal usa)
  especies: [
    { codigo: 'OVINO', nome: 'Ovino', racas: ['SRD', 'Santa Inês', 'Dorper', 'Texel', 'Morada Nova'] },
    { codigo: 'CAPRINO', nome: 'Caprino', racas: ['SRD', 'Boer', 'Saanen', 'Anglo-Nubiano', 'Parda Alpina'] },
    { codigo: 'BOVINO', nome: 'Bovino', racas: ['SRD', 'Nelore', 'Holandês', 'Gir', 'Girolando', 'Angus', 'Jersey'] },
  ],
  // RF-10: faixas iniciais por espécie (FC bpm, FR mpm, temperatura °C, TPC s). TPC 1 a 2 s para todas (observação do RF-10).
  faixas: {
    CAVALO: [28, 40, 8, 16, 37.5, 38.5],
    OVINO: [70, 90, 16, 34, 38.5, 40.0],
    CAPRINO: [70, 95, 15, 30, 38.5, 40.0],
    BOVINO: [60, 80, 24, 36, 37.5, 39.5],
  },
  // RF-04: exames citados na planilha que ainda não estavam na lista
  exames: [['Raspado de pele', 'Dermatológico'], ['Exame oftalmológico (teste de Schirmer, fluoresceína, tonometria)', 'Oftalmológico']],
  // RF-07: lista da planilha (indicação, redes sociais, site, retorno, encaminhamento, outro)
  origens: ['Indicação', 'Redes sociais', 'Site', 'Retorno', 'Encaminhamento', 'Outro'],
  origensAntigas: { 'Já foi atendido': 'Retorno', 'Encaminhamento veterinário': 'Encaminhamento' },
};

module.exports = { DOMINIOS, PELAGENS, DIAGNOSTICOS, EXAMES, MEDICAMENTOS, CLINICAS, PLANILHA };
