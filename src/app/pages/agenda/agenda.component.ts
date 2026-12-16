// RF-56 (agenda por dia e por semana, por clínica), RF-53 (fila "a agendar"), RF-51 e RF-52 (avisos e respostas por WhatsApp).
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { catchError, combineLatest, filter, interval, of, startWith, switchMap } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { RequisitosService } from '../../core/api/requisitos.service';
import { ItemAgenda, Mensagem, OpcoesAgenda, SituacaoAgenda } from '../../core/models/requisitos.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { DialogosService } from '../../shared/dialogs/dialogos.service';
import { TelefonePipe } from '../../shared/formato.pipes';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { StatusBadgeComponent, TomBadge } from '../../shared/status-badge.component';
import { ItemAgendaDialogComponent } from './item-agenda.dialog';
import { RespostaAvisoDialogComponent } from './resposta-aviso.dialog';

const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const somar = (data: string, n: number) => { const d = new Date(`${data}T12:00:00`); d.setDate(d.getDate() + n); return iso(d); };
const inicioSemana = (data: string) => { const d = new Date(`${data}T12:00:00`); return somar(data, -((d.getDay() + 6) % 7)); };
const TONS: Record<SituacaoAgenda, TomBadge> = { 'A agendar': 'warning', Agendado: 'info', Avisado: 'brand', Confirmado: 'success', Remarcar: 'warning', Compareceu: 'success', Faltou: 'danger', Cancelado: 'neutral' };
const TONS_MSG: Record<string, TomBadge> = { 'Na fila': 'neutral', Enviada: 'info', Entregue: 'info', Lida: 'brand', Respondida: 'success', Falhou: 'danger' };

@Component({
  selector: 'app-agenda',
  imports: [
    DatePipe, FormsModule, RouterLink, MatBadgeModule, MatButtonModule, MatButtonToggleModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatMenuModule,
    MatProgressBarModule, MatSelectModule, MatTooltipModule, PageHeaderComponent, StatusBadgeComponent, TelefonePipe,
  ],
  template: `
    <div class="pv-page">
      <app-page-header titulo="Agenda" subtitulo="Horários da clínica, avisos aos responsáveis por WhatsApp e retornos a agendar."
                       [trilha]="[{ rotulo: 'Início', rota: '/inicio' }, { rotulo: 'Agenda' }]">
        @if (ehRecepcao()) { <button mat-flat-button (click)="novo()"><mat-icon>add</mat-icon>Novo horário</button> }
      </app-page-header>

      @if (falhas().length) {
        <mat-card class="falhas" role="alert">
          <div class="cab"><mat-icon>sms_failed</mat-icon><b>{{ falhas().length }} aviso(s) não chegaram ao responsável. Ligue para confirmar o horário.</b></div>
          <ul>
            @for (m of falhas(); track m.id) {
              <li><span><b>{{ m.responsavel }}</b> ({{ m.animal }}) · <span class="num">{{ m.telefone | telefone }}</span> · {{ m.falha?.motivo }}</span>
                @if (ehRecepcao()) { <button mat-button (click)="tratarFalha(m)">Já liguei</button> }</li>
            }
          </ul>
        </mat-card>
      }

      <mat-card>
        <div class="filtros">
          <mat-button-toggle-group [value]="visao()" (change)="visao.set($event.value)" aria-label="Visão" hideSingleSelectionIndicator>
            <mat-button-toggle value="dia">Dia</mat-button-toggle><mat-button-toggle value="semana">Semana</mat-button-toggle>
            <mat-button-toggle value="fila">A agendar @if (fila().length) { <span class="pv-count alerta">{{ fila().length }}</span> }</mat-button-toggle>
          </mat-button-toggle-group>
          @if (visao() !== 'fila') {
            <span class="nav">
              <button mat-icon-button (click)="mover(-1)" aria-label="Anterior"><mat-icon>chevron_left</mat-icon></button>
              <mat-form-field subscriptSizing="dynamic" class="data"><mat-label>Data</mat-label><input matInput type="date" [ngModel]="data()" (ngModelChange)="data.set($event || hoje)"></mat-form-field>
              <button mat-icon-button (click)="mover(1)" aria-label="Próximo"><mat-icon>chevron_right</mat-icon></button>
              <button mat-button (click)="data.set(hoje)">Hoje</button>
            </span>
            <mat-form-field subscriptSizing="dynamic" class="prof"><mat-label>Professor</mat-label>
              <mat-select [ngModel]="professor()" (ngModelChange)="professor.set($event)"><mat-option [value]="null">Todos</mat-option>
                @for (p of opcoes()?.professores ?? []; track p.id) { <mat-option [value]="p.id">{{ p.nome }}</mat-option> }</mat-select></mat-form-field>
          }
        </div>

        @if (carregando()) { <mat-progress-bar mode="indeterminate" /> }

        @if (visao() === 'fila') {
          <p class="muted">Retornos com "previsão em X dias" e horários sem hora marcada. Escolha o horário para tirar da fila.</p>
          @for (i of fila(); track i.id) {
            <div class="linha-item">
              <div class="quando"><b>{{ i.data | date: 'dd/MM/yyyy' }}</b><span class="cell-sub">{{ i.previsaoDias ? 'previsto em ' + i.previsaoDias + ' dias' : 'data desejada' }}</span></div>
              <div class="quem"><b>{{ i.animal }}</b><span class="cell-sub">{{ i.responsavel }} · <span class="num">{{ i.telefone | telefone }}</span></span>
                @if (i.numeroOrigem) { <span class="cell-sub">Retorno de <a [routerLink]="['/atendimentos', i.numeroOrigem]">{{ i.numeroOrigem }}</a></span> }</div>
              <div class="prof-col">{{ i.professor ?? '—' }}</div>
              <div class="acoes">@if (ehRecepcao()) { <button mat-flat-button (click)="marcar(i)"><mat-icon>event</mat-icon>Marcar horário</button> }</div>
            </div>
          } @empty { @if (!carregando()) { <div class="pv-state"><mat-icon>event_available</mat-icon><p>Nenhum retorno esperando horário.</p></div> } }
        } @else {
          @for (g of grupos(); track g.data) {
            <h3 class="dia">{{ g.data | date: "EEEE, dd 'de' MMMM" }}@if (g.data === hoje) { <span class="pv-badge brand">hoje</span> }</h3>
            @for (i of g.itens; track i.id) {
              <div class="linha-item" [class.cancelado]="i.situacao === 'Cancelado'">
                <div class="quando"><b class="num">{{ i.hora ?? 'sem hora' }}</b><span class="cell-sub">{{ i.tipo }}</span></div>
                <div class="quem"><a [routerLink]="['/ficha-animal', i.animalId]"><b>{{ i.animal }}</b></a><span class="cell-sub">{{ i.responsavel }} · <span class="num">{{ i.telefone | telefone }}</span></span>
                  @if (i.observacao) { <span class="cell-sub">{{ i.observacao }}</span> }</div>
                <div class="prof-col">{{ i.professor ?? '—' }}</div>
                <div class="situacao">
                  <app-status-badge [texto]="i.situacao" [tom]="tom(i.situacao)" />
                  @if (i.encaixe) { <span class="pv-badge neutral">encaixe</span> }
                  @if (i.ultimaMensagem; as m) { <app-status-badge [texto]="'Aviso: ' + m.status" [tom]="tomMsg(m.status)" [matTooltip]="m.motivoFalha ?? ''" /> }
                  @if (i.remarcacoes.length) { <span class="cell-sub">antes: {{ i.remarcacoes.at(-1)!.data | date: 'dd/MM' }} {{ i.remarcacoes.at(-1)!.hora }}</span> }
                </div>
                <div class="acoes">
                  @if (ehRecepcao()) {
                    <button mat-icon-button [matMenuTriggerFor]="menu" [attr.aria-label]="'Ações de ' + i.animal"><mat-icon>more_vert</mat-icon></button>
                    <mat-menu #menu="matMenu">
                      <button mat-menu-item (click)="remarcar(i)"><mat-icon>edit_calendar</mat-icon>Remarcar</button>
                      <button mat-menu-item (click)="avisar(i)" [disabled]="!i.hora"><mat-icon>chat</mat-icon>Avisar por WhatsApp</button>
                      <button mat-menu-item (click)="avisarManual(i)" [disabled]="!i.hora"><mat-icon>open_in_new</mat-icon>Abrir conversa e registrar envio</button>
                      <button mat-menu-item (click)="responder(i)" [disabled]="!i.ultimaMensagem"><mat-icon>reply</mat-icon>Registrar resposta do responsável</button>
                      <button mat-menu-item (click)="situacao(i, 'Confirmado')"><mat-icon>check_circle</mat-icon>Marcar confirmado</button>
                      <button mat-menu-item (click)="situacao(i, 'Compareceu')"><mat-icon>how_to_reg</mat-icon>Compareceu</button>
                      <button mat-menu-item (click)="situacao(i, 'Faltou')"><mat-icon>person_off</mat-icon>Faltou</button>
                      <button mat-menu-item (click)="situacao(i, 'Remarcar')"><mat-icon>event_repeat</mat-icon>Precisa remarcar</button>
                      <button mat-menu-item (click)="cancelar(i)"><mat-icon>event_busy</mat-icon>Cancelar</button>
                    </mat-menu>
                  }
                </div>
                @if (i.respostaPendente; as r) {
                  <div class="resposta">
                    <mat-icon>forum</mat-icon>
                    <span>O responsável @switch (r.tipo) { @case ('outro-horario') { pediu outro horário@if (r.novaData) { : {{ r.novaData | date: 'dd/MM' }} {{ r.novaHora }} } } @case ('cancela') { pediu para cancelar } @default { respondeu } }@if (r.texto) { : “{{ r.texto }}” }</span>
                    @if (ehRecepcao()) {
                      @if (r.tipo !== 'texto') { <button mat-stroked-button (click)="tratar(i, 'aceitar')">Aceitar</button> }
                      <button mat-button (click)="tratar(i, 'remarcar')">Marcar para remarcar</button>
                      <button mat-button (click)="tratar(i, 'descartar')">Descartar</button>
                    }
                  </div>
                }
              </div>
            }
          } @empty { @if (!carregando()) { <div class="pv-state"><mat-icon>event</mat-icon><p>Nenhum horário {{ visao() === 'dia' ? 'neste dia' : 'nesta semana' }}.</p></div> } }
        }
      </mat-card>
    </div>
  `,
  styles: [`
    .filtros { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 4px 4px 12px; } .nav { display: inline-flex; align-items: center; gap: 4px; } .data { width: 170px; } .prof { width: 220px; }
    h3.dia { margin: 16px 0 6px; font-size: 14.5px; text-transform: capitalize; display: flex; gap: 8px; align-items: center; }
    .linha-item { display: grid; grid-template-columns: 96px minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1.4fr) 48px; gap: 10px; align-items: center; padding: 10px 8px; border-bottom: 1px solid var(--pv-border);
      @media (max-width: 900px) { grid-template-columns: 80px 1fr 48px; .prof-col, .situacao { grid-column: 2 / 3; } }
      .quando, .quem { display: flex; flex-direction: column; } .situacao { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; } &.cancelado { opacity: .6; } }
    .resposta { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 8px 10px; background: var(--pv-info-bg); border: 1px solid var(--pv-info-bd); border-radius: var(--pv-radius-sm); mat-icon { color: var(--pv-info); } }
    .falhas { border: 1px solid var(--pv-danger-bd); background: var(--pv-danger-bg); padding: 12px 16px; .cab { display: flex; gap: 8px; align-items: center; } ul { margin: 8px 0 0; padding: 0; list-style: none; li { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; } } }
    .muted { color: var(--pv-text-muted); margin: 4px 8px 8px; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgendaComponent {
  private readonly req = inject(RequisitosService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly dialogos = inject(DialogosService);
  private readonly snack = inject(MatSnackBar);

  protected readonly hoje = iso(new Date());
  protected readonly visao = signal<'dia' | 'semana' | 'fila'>('dia');
  protected readonly data = signal(this.hoje);
  protected readonly professor = signal<number | null>(null);
  protected readonly carregando = signal(true);
  protected readonly ehRecepcao = computed(() => ['recepcao', 'admin'].includes(this.auth.perfil() ?? ''));
  /** Muda para recarregar depois de uma ação. */
  private readonly versao = signal(0);
  protected readonly opcoes = toSignal(this.req.opcoesAgenda().pipe(catchError(() => of(null as OpcoesAgenda | null))), { initialValue: null as OpcoesAgenda | null });
  protected readonly itens = signal<ItemAgenda[]>([]);
  protected readonly fila = signal<ItemAgenda[]>([]);
  protected readonly falhas = signal<Mensagem[]>([]);

  protected readonly grupos = computed(() => {
    const m = new Map<string, ItemAgenda[]>();
    for (const i of this.itens()) m.set(i.data, [...(m.get(i.data) ?? []), i]);
    return [...m.entries()].map(([data, itens]) => ({ data, itens }));
  });

  constructor() {
    // lista do período e fila "a agendar"
    combineLatest([toObservable(this.visao), toObservable(this.data), toObservable(this.professor), toObservable(this.versao)]).pipe(
      switchMap(([visao, data, prof]) => {
        this.carregando.set(true);
        const de = visao === 'semana' ? inicioSemana(data) : data;
        const ate = visao === 'semana' ? somar(de, 6) : data;
        return combineLatest([this.req.agenda(de, ate, prof).pipe(catchError(() => of([] as ItemAgenda[]))), this.req.aAgendar().pipe(catchError(() => of([] as ItemAgenda[])))]);
      }),
      takeUntilDestroyed(),
    ).subscribe(([itens, fila]) => { this.itens.set(itens); this.fila.set(fila); this.carregando.set(false); });
    // avisos que falharam: confere a cada 30 s (a recepção precisa ver a falha logo)
    interval(30_000).pipe(startWith(0), switchMap(() => this.req.mensagens({ falhas: true }).pipe(catchError(() => of([] as Mensagem[])))), takeUntilDestroyed()).subscribe(l => this.falhas.set(l));
  }

  protected tom(s: SituacaoAgenda): TomBadge { return TONS[s]; }
  protected tomMsg(s: string): TomBadge { return TONS_MSG[s] ?? 'neutral'; }
  protected mover(n: number): void { this.data.set(somar(this.data(), n * (this.visao() === 'semana' ? 7 : 1))); }
  private recarregar(): void { this.versao.update(v => v + 1); this.req.mensagens({ falhas: true }).subscribe(l => this.falhas.set(l)); }
  private erro(e: unknown): void { this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 7000 }); }
  private aviso(t: string): void { this.snack.open(t, 'Fechar', { duration: 3500 }); }

  protected novo(): void {
    const o = this.opcoes();
    if (!o) return;
    this.dialog.open(ItemAgendaDialogComponent, { data: { opcoes: o, dataInicial: this.data() }, maxWidth: '95vw' }).afterClosed().pipe(filter(Boolean)).subscribe(() => { this.aviso('Horário incluído.'); this.recarregar(); });
  }
  protected marcar(i: ItemAgenda): void { this.remarcar(i); }
  protected remarcar(i: ItemAgenda): void {
    const o = this.opcoes();
    if (!o) return;
    this.dialog.open(ItemAgendaDialogComponent, { data: { opcoes: o, dataInicial: i.data, item: i }, maxWidth: '95vw' }).afterClosed().pipe(filter(Boolean)).subscribe(() => { this.aviso('Horário salvo.'); this.recarregar(); });
  }
  protected situacao(i: ItemAgenda, s: SituacaoAgenda): void {
    this.req.situacaoItem(i.id, s).subscribe({ next: () => this.recarregar(), error: e => this.erro(e) });
  }
  protected cancelar(i: ItemAgenda): void {
    this.dialogos.pedirTexto({ titulo: `Cancelar o horário de ${i.animal}`, rotulo: 'Motivo do cancelamento', confirmar: 'Cancelar horário', perigo: true })
      .pipe(filter((m): m is string => !!m), switchMap(m => this.req.situacaoItem(i.id, 'Cancelado', m))).subscribe({ next: () => this.recarregar(), error: e => this.erro(e) });
  }
  protected avisar(i: ItemAgenda): void {
    this.req.avisar(i.id).subscribe({
      next: m => { this.aviso(m.status === 'Falhou' ? `O aviso não foi enviado: ${m.falha?.motivo}.` : m.status === 'Na fila' ? `Aviso na fila: ${m.motivoFila}. Sai sozinho no horário permitido.` : 'Aviso enviado.'); this.recarregar(); },
      error: e => this.erro(e),
    });
  }
  /** Plano B sem contrato com o provedor: abre a conversa com o texto pronto e registra o envio depois que a recepção manda. */
  protected avisarManual(i: ItemAgenda): void {
    this.req.avisoPronto(i.id).subscribe({
      next: p => {
        window.open(p.link, '_blank', 'noopener');
        this.dialogos.confirmar({ titulo: 'Você enviou a mensagem?', mensagem: `A conversa com ${i.responsavel} foi aberta no WhatsApp com o texto pronto. Depois de enviar, registre o envio para ficar no histórico.`, confirmar: 'Sim, enviei', cancelar: 'Ainda não' })
          .pipe(filter(Boolean), switchMap(() => this.req.avisar(i.id, { manual: true }))).subscribe({ next: () => { this.aviso('Envio registrado.'); this.recarregar(); }, error: e => this.erro(e) });
      },
      error: e => this.erro(e),
    });
  }
  protected responder(i: ItemAgenda): void {
    this.req.mensagens({ agendaId: i.id }).subscribe(l => {
      const m = l[0];
      if (!m) return;
      this.dialog.open(RespostaAvisoDialogComponent, { data: m, maxWidth: '95vw' }).afterClosed().pipe(filter(Boolean)).subscribe(() => { this.aviso('Resposta registrada.'); this.recarregar(); });
    });
  }
  protected tratar(i: ItemAgenda, acao: 'aceitar' | 'remarcar' | 'descartar'): void {
    this.req.tratarResposta(i.id, { acao }).subscribe({ next: () => { this.aviso('Resposta tratada.'); this.recarregar(); }, error: e => {
      if (e?.error?.conflito) this.dialogos.confirmar({ titulo: 'Horário ocupado', mensagem: `${e.error.message} Deseja manter os dois (encaixe)?`, confirmar: 'Marcar como encaixe' }).pipe(filter(Boolean), switchMap(() => this.req.tratarResposta(i.id, { acao, encaixe: true }))).subscribe(() => this.recarregar());
      else this.erro(e);
    } });
  }
  protected tratarFalha(m: Mensagem): void { this.req.tratarFalha(m.id).subscribe({ next: () => this.recarregar(), error: e => this.erro(e) }); }
}
