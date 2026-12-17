// Lista de atendimentos da clínica. Um só componente atende três telas, escolhidas pelo dado `modo` da rota:
//   todos   → /atendimentos          (todos, com filtro de situação)
//   revisao → /revisao               (fila do professor: só "Em revisão", o mais antigo primeiro)
//   meus    → /meus-atendimentos     (do aluno logado)
// "Atendimentos" e "Meus atendimentos" abrem no QUADRO (cards por situação); o botão Lista volta à tabela. A escolha fica
// guardada neste navegador. A fila de revisão continua em lista (ordem de chegada).
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { environment } from '../../../environments/environment';
import { AtendimentoListaService } from '../../core/api/atendimento-lista.service';
import { AuthService } from '../../core/auth.service';
import { ColunaQuadroId } from '../../core/api/atendimento-lista.service';
import { listaPaginada } from '../../shared/lista-paginada';
import { QuadroAtendimentosComponent } from './quadro-atendimentos.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';

export type ModoAtendimentos = 'todos' | 'revisao' | 'meus';

const TEXTOS: Record<ModoAtendimentos, { titulo: string; subtitulo: string; subtituloQuadro: string; vazio: string }> = {
  todos: { titulo: 'Atendimentos', subtitulo: 'Todos os atendimentos da clínica, do mais recente para o mais antigo.',
    subtituloQuadro: 'Todos os atendimentos da clínica, organizados por situação. Do mais recente para o mais antigo em cada coluna.', vazio: 'Nenhum atendimento encontrado.' },
  revisao: { titulo: 'Fila de revisão', subtitulo: 'Atendimentos enviados pelos alunos e aguardando validação. O que espera há mais tempo aparece primeiro.',
    subtituloQuadro: '', vazio: 'Nenhum atendimento aguardando revisão.' },
  meus: { titulo: 'Meus atendimentos', subtitulo: 'Histórico dos atendimentos em que você é o aluno responsável.',
    subtituloQuadro: 'Seus atendimentos organizados por situação.', vazio: 'Você ainda não tem atendimentos.' },
};
const CHAVE_VISAO = 'pv.atendimentos.visao';
type Visao = 'quadro' | 'lista';
function visaoGuardada(): Visao {
  try { return localStorage.getItem(CHAVE_VISAO) === 'lista' ? 'lista' : 'quadro'; } catch { return 'quadro'; }
}
/** Situação do atendimento → coluna do quadro (para o filtro vindo da URL valer nas duas visões). */
const COLUNA_DA_SITUACAO: Record<string, ColunaQuadroId> = { 'Em andamento': 'andamento', 'Em revisão': 'avaliacao', Devolvido: 'devolvido', Validado: 'validado' };

/** Aluno de demonstração: no modo demo, quem não é aluno vê os atendimentos dele em "Meus atendimentos". */
const ALUNO_DEMO = 'Ana Lima';

@Component({
  selector: 'app-atendimentos',
  imports: [
    DatePipe, RouterLink, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatPaginatorModule,
    MatProgressBarModule, MatSelectModule, MatTableModule, PageHeaderComponent, StatusBadgeComponent, QuadroAtendimentosComponent,
  ],
  templateUrl: './atendimentos.component.html',
  styleUrl: './atendimentos.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AtendimentosComponent {
  private readonly service = inject(AtendimentoListaService);
  private readonly auth = inject(AuthService);

  /** Vem de `data: { modo }` na rota (withComponentInputBinding). */
  readonly modo = input<ModoAtendimentos>('todos');
  readonly texto = computed(() => TEXTOS[this.modo()]);
  readonly situacoes = ['Em andamento', 'Em revisão', 'Devolvido', 'Validado'];
  readonly alunoDemo = ALUNO_DEMO;
  readonly situacao = signal('');
  /** `?situacao=Validado` na URL (links dos cartões de indicadores) já abre filtrado. */
  readonly situacaoNaUrl = input<string | undefined>(undefined, { alias: 'situacao' });
  readonly colunas = ['numero', 'paciente', 'tipo', 'equipe', 'status', 'acoes'];

  /** Quadro (cards por situação) ou lista (tabela). A fila de revisão é sempre lista. */
  readonly visao = signal<Visao>(visaoGuardada());
  readonly emQuadro = computed(() => this.modo() !== 'revisao' && this.visao() === 'quadro');
  readonly colunasQuadro: { id: ColunaQuadroId; nome: string }[] = [
    { id: 'avaliacao', nome: 'Em avaliação' }, { id: 'andamento', nome: 'Em andamento' }, { id: 'validado', nome: 'Validado' },
    { id: 'devolvido', nome: 'Devolvido' }, { id: 'concluido', nome: 'Concluído' },
  ];
  readonly coluna = signal<ColunaQuadroId | ''>('');
  readonly totalQuadro = signal(0);

  mudarVisao(v: Visao): void {
    this.visao.set(v);
    try { localStorage.setItem(CHAVE_VISAO, v); } catch { /* navegador sem armazenamento: vale só nesta visita */ }
  }

  /** No modo demonstração, quem não é aluno enxerga "Meus atendimentos" como o aluno de demonstração. */
  readonly demo = computed(() => environment.modoDemo && this.auth.perfil() !== 'aluno');
  readonly nomeAluno = computed(() => (this.demo() ? ALUNO_DEMO : (this.auth.usuario()?.nome ?? '')));

  readonly lista = listaPaginada(c => {
    const modo = this.modo();
    return this.service.listar({
      q: c.q, pagina: c.pagina ?? 1, tamanho: c.tamanho ?? 10,
      status: modo === 'revisao' ? 'Em revisão' : modo === 'todos' ? this.situacao() || undefined : undefined,
      aluno: modo === 'meus' ? this.nomeAluno() : undefined,
      maisAntigoPrimeiro: modo === 'revisao',
    });
  });

  constructor() {
    effect(() => {
      const s = this.situacaoNaUrl();
      untracked(() => {
        if (!s || !this.situacoes.includes(s)) return;
        this.situacao.set(s);
        this.coluna.set(COLUNA_DA_SITUACAO[s] ?? '');
      });
    });
    // trocar o filtro de situação volta para a página 1 e consulta de novo
    effect(() => { this.situacao(); untracked(() => { this.lista.buscar(this.lista.termo()); this.lista.recarregar(); }); });
  }
}
