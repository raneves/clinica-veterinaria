// T06 · Ficha do animal (RF-27) — dados da API; inclui CRUD dos registros do prontuário por diálogos.
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { DatePipe, DecimalPipe, LowerCasePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Subject, catchError, filter, map, of, switchMap, take } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipListboxChange, MatChipsModule } from '@angular/material/chips';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ExamesAbertosComponent } from './exames-abertos/exames-abertos.component';
import { AuthService } from '../../core/auth/auth.service';
import { DominioService } from '../../core/api/dominio.service';
import { FichaService } from '../../core/api/ficha.service';
import { AtendimentoService, ExameService, PrescricaoService, VacinaService } from '../../core/api/prontuario.services';
import { Atendimento, Prescricao, TipoEvento } from '../../core/models/clinica.models';
import { nomeEspecie, sexoRotulo } from '../../core/util/animal.util';
import { mensagemDeErro } from '../../core/util/http-error';
import { TelefonePipe } from '../../shared/pipes/formato.pipes';
import { DialogosService } from '../../shared/dialogs/dialogos.service';
import { StatusBadgeComponent } from '../../shared/status-badge/status-badge.component';
import { ROTULO_REGISTRO, TipoRegistro, montarFormulario } from './ficha-formularios';
import { EventoLinhaDoTempo, FichaVM, montarFichaVM } from './ficha-animal.view-model';
import { AberturaAtendimentoService } from '../atendimento/abertura-atendimento.service';
import { TipoAtendimento } from '../../core/models/atendimento.models';
import { AnexosExameComponent } from '../../shared/anexos-exame/anexos-exame.component';
import { AvatarComponent } from '../../shared/avatar/avatar.component';

interface Estado { carregando: boolean; erro: string | null; dados: FichaVM | null; }
const CARREGANDO: Estado = { carregando: true, erro: null, dados: null };

function mensagemErroFicha(e: unknown): string {
  if (e instanceof HttpErrorResponse && e.status === 404) return 'Paciente não encontrado.';
  return mensagemDeErro(e, 'Erro ao carregar a ficha do paciente.');
}

@Component({
  selector: 'app-ficha-animal',
  imports: [
    DatePipe, DecimalPipe, LowerCasePipe, RouterLink, MatButtonModule, MatCardModule, MatChipsModule, MatIconModule,
    MatProgressSpinnerModule, MatSnackBarModule, MatTableModule, MatTabsModule, MatTooltipModule, StatusBadgeComponent, TelefonePipe,
    AvatarComponent, AnexosExameComponent, ExamesAbertosComponent,
  ],
  templateUrl: './ficha-animal.component.html',
  styleUrl: './ficha-animal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FichaAnimalComponent {
  /** Vem da rota `/ficha-animal/:id` (withComponentInputBinding). */
  readonly id = input.required<string>();

  private readonly fichas = inject(FichaService);
  private readonly dominio = inject(DominioService);
  private readonly dialogos = inject(DialogosService);
  private readonly snack = inject(MatSnackBar);
  private readonly abertura = inject(AberturaAtendimentoService);
  private readonly servicos = {
    atendimento: inject(AtendimentoService), prescricao: inject(PrescricaoService),
    exame: inject(ExameService), vacina: inject(VacinaService),
  };

  private readonly auth = inject(AuthService);
  protected readonly ehVeterinario = computed(() => ['professor', 'rt'].includes(this.auth.perfil() ?? ''));
  protected readonly ehAluno = computed(() => this.auth.perfil() === 'aluno');

  readonly especie = nomeEspecie;
  readonly sexo = sexoRotulo;

  readonly estado = signal<Estado>(CARREGANDO);
  private readonly pedido$ = new Subject<{ id: string; silencioso: boolean }>();

  readonly colunasPeso = ['data', 'atendimento', 'peso', 'ecc'];
  readonly colunasAtendimento = ['data', 'atendimento', 'equipe', 'status', 'peso', 'acoes'];
  readonly colunasPrescricao = ['data', 'medicamento', 'posologia', 'receita', 'desfecho', 'acoes'];
  readonly colunasExame = ['data', 'nome', 'situacao', 'acoes'];
  readonly colunasVacina = ['nome', 'data', 'lote', 'registro', 'acoes'];

  readonly filtro = signal<'all' | TipoEvento>('all');
  readonly eventosFiltrados = computed(() => {
    const eventos = this.estado().dados?.eventos ?? [];
    const f = this.filtro();
    return f === 'all' ? eventos : eventos.filter(e => e.tipo === f);
  });

  constructor() {
    toObservable(this.id).pipe(takeUntilDestroyed()).subscribe(id => this.pedido$.next({ id, silencioso: false }));
    this.pedido$.pipe(
      switchMap(({ id, silencioso }) => {
        if (!silencioso) this.estado.set(CARREGANDO);
        return this.fichas.carregar(id).pipe(
          map((ficha): Estado => ({ carregando: false, erro: null, dados: montarFichaVM(ficha) })),
          catchError(e => of<Estado>({ carregando: false, erro: mensagemErroFicha(e), dados: null })),
        );
      }),
      takeUntilDestroyed(),
    ).subscribe(e => this.estado.set(e));
  }

  onFiltro(ev: MatChipListboxChange): void { this.filtro.set(ev.value ?? 'all'); }
  tentarNovamente(): void { this.pedido$.next({ id: this.id(), silencioso: false }); }
  asAtendimento(e: EventoLinhaDoTempo): Atendimento { return e.ref as Atendimento; }
  asPrescricao(e: EventoLinhaDoTempo): Prescricao { return e.ref as Prescricao; }
  posologia(p: Prescricao): string { return [p.dose, p.via, p.frequencia, p.duracao].filter(Boolean).join(' · ') || '—'; }

  /** Número do atendimento da prescrição (vazio se ele é de outra clínica e não está na ficha). */
  protected numeroDoAtendimento(p: Prescricao): string { return this.estado().dados?.atendimentos.find(a => a.id === p.atendimentoId)?.numero ?? ''; }

  /** RF-04 e RF-23: abre o atendimento (ou o retorno) pelo diálogo de abertura e vai para a tela dele. */
  abrirAtendimento(tipo?: TipoAtendimento): void {
    const d = this.estado().dados;
    if (d) this.abertura.abrir(d.animal, d.responsavel, tipo);
  }

  // ---- CRUD dos registros do prontuário ----
  novo(tipo: TipoRegistro, padrao?: Record<string, unknown>): void { this.abrir(tipo, undefined, padrao); }
  editar(tipo: TipoRegistro, registro: { id: number }): void { this.abrir(tipo, registro); }

  excluir(tipo: TipoRegistro, registro: { id: number }, descricao: string): void {
    this.dialogos.confirmar({
      titulo: `Excluir ${ROTULO_REGISTRO[tipo]}`, mensagem: `Excluir ${descricao}? Esta ação não pode ser desfeita.`,
      confirmar: 'Excluir', perigo: true,
    }).pipe(filter(Boolean), switchMap(() => this.servicos[tipo].remover(registro.id))).subscribe({
      next: () => { this.snack.open('Registro excluído.', 'Fechar', { duration: 3000 }); this.recarregar(); },
      error: e => this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 6000 }),
    });
  }

  private abrir(tipo: TipoRegistro, atual?: { id: number }, padrao?: Record<string, unknown>): void {
    const animalId = this.estado().dados?.animal.id;
    if (!animalId) return;
    this.dominio.dominios$.pipe(
      take(1),
      switchMap(d => this.dialogos.formulario(montarFormulario(tipo, d, animalId, this.servicos[tipo] as never, atual, padrao))),
      filter(Boolean),
    ).subscribe(() => { this.snack.open('Registro salvo.', 'Fechar', { duration: 3000 }); this.recarregar(); });
  }

  /** Atualiza os dados sem voltar ao "carregando" (mantém a aba e a rolagem). */
  protected recarregar(): void { this.pedido$.next({ id: this.id(), silencioso: true }); }
}
