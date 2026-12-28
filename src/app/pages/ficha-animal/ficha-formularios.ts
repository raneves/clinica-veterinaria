// Definição dos formulários (diálogos) dos registros do prontuário: atendimento, prescrição, exame e vacina.
import { Observable } from 'rxjs';
import { CrudService } from '../../core/api/crud.service';
import { Dominios } from '../../core/models/clinica.models';
import { CampoForm, DadosFormulario } from '../../shared/dialogs/form-dialog/form-dialog.component';
import { hojeIso } from '../../core/util/data';

export type TipoRegistro = 'atendimento' | 'prescricao' | 'exame' | 'vacina';
type Servico = CrudService<{ id: number }, Record<string, unknown>>;

interface Definicao {
  rotulo: string; feminino?: boolean; campos: CampoForm[]; inicial: Record<string, unknown>;
  /** Converte o registro da API para os campos planos do formulário (e o inverso ao salvar). */
  achatar?: (registro: Record<string, unknown>) => Record<string, unknown>;
  aninhar?: (valor: Record<string, unknown>) => Record<string, unknown>;
}

const numeroOuNulo = (v: unknown): number | null => (typeof v === 'number' && !Number.isNaN(v) ? v : null);

const hoje = hojeIso;

function definicao(tipo: TipoRegistro, d: Dominios): Definicao {
  switch (tipo) {
    case 'atendimento': return {
      rotulo: 'atendimento',
      campos: [
        { nome: 'data', rotulo: 'Data', tipo: 'data', obrigatorio: true },
        { nome: 'tipo', rotulo: 'Tipo', tipo: 'select', obrigatorio: true, opcoes: d.tiposAtendimento },
        { nome: 'diagnostico', rotulo: 'Diagnóstico ou queixa principal', tipo: 'texto', inteira: true },
        { nome: 'aluno', rotulo: 'Aluno', tipo: 'texto' },
        { nome: 'professor', rotulo: 'Professor', tipo: 'texto' },
        { nome: 'status', rotulo: 'Situação', tipo: 'select', obrigatorio: true, opcoes: d.statusAtendimento },
        { nome: 'pesoKg', rotulo: 'Peso (kg)', tipo: 'numero', obrigatorio: true, min: 0, passo: 0.1 },
        { nome: 'escoreCorporal', rotulo: 'Escore corporal (1–9)', tipo: 'numero', obrigatorio: true, min: 1, max: 9, passo: 1 },
        // sinais vitais (RF-10): a ficha mostra se cada um está normal para a espécie (RF-42)
        { nome: 'fc', rotulo: 'Freq. cardíaca (bpm)', tipo: 'numero', min: 0, passo: 1 },
        { nome: 'fr', rotulo: 'Freq. respiratória (mpm)', tipo: 'numero', min: 0, passo: 1 },
        { nome: 'temp', rotulo: 'Temperatura (°C)', tipo: 'numero', min: 0, passo: 0.1 },
        { nome: 'tpc', rotulo: 'TPC (segundos)', tipo: 'numero', min: 0, passo: 1 },
      ],
      inicial: { data: hoje(), tipo: d.tiposAtendimento[0], status: d.statusAtendimento[0], escoreCorporal: 5 },
      achatar: r => ({ ...r, ...((r['sinaisVitais'] as Record<string, unknown> | undefined) ?? {}) }),
      aninhar: v => {
        const { fc, fr, temp, tpc, ...resto } = v;
        return { ...resto, sinaisVitais: Object.fromEntries(Object.entries({ fc, fr, temp, tpc }).map(([k, x]) => [k, numeroOuNulo(x)])) };
      },
    };
    case 'prescricao': return {
      rotulo: 'prescrição', feminino: true,
      campos: [
        { nome: 'data', rotulo: 'Data', tipo: 'data', obrigatorio: true },
        { nome: 'medicamento', rotulo: 'Medicamento', tipo: 'texto', obrigatorio: true },
        { nome: 'principioAtivo', rotulo: 'Princípio ativo', tipo: 'texto', inteira: true },
        { nome: 'dose', rotulo: 'Dose', tipo: 'texto' },
        { nome: 'via', rotulo: 'Via', tipo: 'select', opcoes: d.vias },
        { nome: 'frequencia', rotulo: 'Frequência', tipo: 'texto', dica: 'Ex.: SID, BID, 2x/semana' },
        { nome: 'duracao', rotulo: 'Duração', tipo: 'texto', dica: 'Ex.: 7 dias' },
        { nome: 'receita', rotulo: 'Receita', tipo: 'select', obrigatorio: true, opcoes: d.receitas },
        { nome: 'desfecho', rotulo: 'Desfecho', tipo: 'select', opcoes: d.desfechos },
      ],
      inicial: { data: hoje(), receita: d.receitas[0], desfecho: 'Rascunho' },
    };
    case 'exame': return {
      rotulo: 'exame',
      campos: [
        { nome: 'data', rotulo: 'Data', tipo: 'data', obrigatorio: true },
        { nome: 'nome', rotulo: 'Exame', tipo: 'texto', obrigatorio: true },
        { nome: 'info', rotulo: 'Resultado ou observação', tipo: 'texto', inteira: true },
        { nome: 'icone', rotulo: 'Formato do resultado', tipo: 'select', obrigatorio: true, opcoes: d.formatosExame.map(f => ({ valor: f.valor, rotulo: f.rotulo })) },
        { nome: 'pendente', rotulo: 'Aguardando laudo', tipo: 'checkbox' },
      ],
      inicial: { data: hoje(), icone: d.formatosExame[0]?.valor, pendente: false },
    };
    case 'vacina': return {
      rotulo: 'vacina', feminino: true,
      campos: [
        { nome: 'nome', rotulo: 'Vacina', tipo: 'texto', obrigatorio: true },
        { nome: 'data', rotulo: 'Data de aplicação', tipo: 'data', obrigatorio: true },
        { nome: 'lote', rotulo: 'Produto / lote', tipo: 'texto', inteira: true },
        { nome: 'registroEm', rotulo: 'Registrada em', tipo: 'data', obrigatorio: true },
        { nome: 'registroOrigem', rotulo: 'Origem do registro', tipo: 'select', obrigatorio: true, opcoes: d.origensVacina },
      ],
      inicial: { data: hoje(), registroEm: hoje(), registroOrigem: d.origensVacina[0] },
    };
  }
}

export function montarFormulario(
  tipo: TipoRegistro, d: Dominios, animalId: number, servico: Servico,
  atual?: { id: number }, padrao: Record<string, unknown> = {},
): DadosFormulario {
  const def = definicao(tipo, d);
  const salvar = (valor: Record<string, unknown>): Observable<unknown> => {
    const v = def.aninhar ? def.aninhar(valor) : valor;
    return atual ? servico.atualizar(atual.id, { ...atual, ...v, animalId }) : servico.criar({ ...v, animalId });
  };
  return {
    titulo: `${atual ? 'Editar' : def.feminino ? 'Nova' : 'Novo'} ${def.rotulo}`,
    campos: def.campos,
    valor: atual ? (def.achatar ? def.achatar(atual as unknown as Record<string, unknown>) : (atual as unknown as Record<string, unknown>)) : { ...def.inicial, ...padrao },
    confirmar: atual ? 'Salvar alterações' : 'Adicionar',
    salvar,
  };
}

export const ROTULO_REGISTRO: Record<TipoRegistro, string> = {
  atendimento: 'atendimento', prescricao: 'prescrição', exame: 'exame', vacina: 'vacina',
};
