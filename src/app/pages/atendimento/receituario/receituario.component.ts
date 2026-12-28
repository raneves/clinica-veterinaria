// RF-19 (receituário simples) e RF-20 (controle especial em 2 vias: farmácia e responsável, com comprador e fornecedor em branco).
// O conteúdo vem do registro emitido (não muda depois). Para guardar em PDF, use Imprimir > Salvar como PDF.
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { catchError, map, of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { listaDeAtendimentos } from '../../../core/auth/acesso';
import { AtendimentoClinicoService } from '../../../core/api/atendimento-clinico.service';
import { RequisitosService } from '../../../core/api/requisitos.service';
import { ItemPrescricao, Receituario } from '../../../core/models/atendimento.models';
import { CpfPipe, TelefonePipe } from '../../../shared/pipes/formato.pipes';
import { unidadeVolume } from '../secoes/secao-prescricao/secao-prescricao.component';
import { AvatarComponent } from '../../../shared/avatar/avatar.component';

@Component({
  selector: 'app-receituario',
  imports: [DatePipe, DecimalPipe, RouterLink, MatButtonModule, MatIconModule, CpfPipe, TelefonePipe, AvatarComponent],
  templateUrl: './receituario.component.html',
  styleUrl: './receituario.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReceituarioComponent {
  /** Vem da rota `/receituarios/:id`. */
  readonly id = input.required<string>();
  private readonly service = inject(AtendimentoClinicoService);
  private readonly auth = inject(AuthService);
  protected readonly lista = computed(() => listaDeAtendimentos(this.auth.perfil()));
  /** `undefined` = carregando, `null` = não encontrado. */
  protected readonly receita = toSignal(toObservable(this.id).pipe(
    switchMap(id => this.service.receituario(id).pipe(map(r => r as Receituario | null), catchError(() => of(null)))),
  ));
  protected readonly vias = computed(() => this.receita()?.vias ?? []);
  private readonly req = inject(RequisitosService);
  /** RNF-07: código que prova que o receituário emitido não foi alterado. */
  protected readonly codigo = toSignal(toObservable(this.id).pipe(switchMap(id => this.req.verificacao(Number(id)).pipe(map(v => v.codigo), catchError(() => of(''))))), { initialValue: '' });

  /** Horários sugeridos pela frequência (a clínica orienta; o responsável ajusta à sua rotina). */
  protected horarios(p: ItemPrescricao): string {
    const f = p.frequencia.toUpperCase();
    if (f.startsWith('SID')) return 'Uma vez ao dia, de manhã (por exemplo, às 08:00).';
    if (f.startsWith('BID')) return 'A cada 12 horas (por exemplo, às 08:00 e às 20:00).';
    if (f.startsWith('TID')) return 'A cada 8 horas (por exemplo, às 06:00, 14:00 e 22:00).';
    if (f.startsWith('QID')) return 'A cada 6 horas (por exemplo, às 06:00, 12:00, 18:00 e 00:00).';
    if (f.includes('48')) return 'Um dia sim, um dia não, sempre no mesmo horário.';
    if (f.startsWith('SEMANAL')) return 'Uma vez por semana, sempre no mesmo dia.';
    if (f.includes('ÚNICA') || f.includes('UNICA')) return 'Dose única.';
    return `${p.frequencia}.`;
  }
  /** Quantos dias e até quando (a partir da data da receita). */
  protected duracao(p: ItemPrescricao, emitidoEm: string): string {
    const n = Number(/\d+/.exec(p.duracao)?.[0]);
    if (!n || !/dia/i.test(p.duracao)) return `Duração: ${p.duracao}.`;
    const fim = new Date(emitidoEm); fim.setDate(fim.getDate() + n - 1);
    return `Por ${n} dia${n > 1 ? 's' : ''}, até ${fim.toLocaleDateString('pt-BR')}.`;
  }
  protected readonly unidade = unidadeVolume;
  protected imprimir(): void { window.print(); }
}
