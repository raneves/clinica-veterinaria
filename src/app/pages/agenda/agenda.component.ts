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
import { AuthService } from '../../core/auth/auth.service';
import { RequisitosService } from '../../core/api/requisitos.service';
import { ItemAgenda, Mensagem, OpcoesAgenda, SituacaoAgenda } from '../../core/models/requisitos.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { DialogosService } from '../../shared/dialogs/dialogos.service';
import { TelefonePipe } from '../../shared/pipes/formato.pipes';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { StatusBadgeComponent, TomBadge } from '../../shared/status-badge/status-badge.component';
import { ItemAgendaDialogComponent } from './item-agenda-dialog/item-agenda.dialog';
import { RespostaAvisoDialogComponent } from './resposta-aviso-dialog/resposta-aviso.dialog';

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
  templateUrl: './agenda.component.html',
  styleUrl: './agenda.component.css',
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
