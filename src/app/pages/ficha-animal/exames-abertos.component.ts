// RF-55: exames solicitados que ainda não têm resultado, visíveis na ficha para o retorno.
import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { catchError, of, switchMap } from 'rxjs';
import { RequisitosService } from '../../core/api/requisitos.service';
import { ExameAberto } from '../../core/models/requisitos.models';

@Component({
  selector: 'app-exames-abertos',
  imports: [DatePipe, RouterLink, MatIconModule],
  template: `
    @if (lista().length) {
      <div class="faixa" role="status">
        <mat-icon>biotech</mat-icon>
        <div><b>{{ lista().length }} exame(s) aguardando resultado</b>
          <ul>@for (e of lista(); track e.id) { <li>{{ e.nome }} · {{ e.situacao }} · pedido em {{ e.dataSolicitacao | date: 'dd/MM/yyyy' }}@if (e.numero) { · <a [routerLink]="['/atendimentos', e.numero]">{{ e.numero }}</a> }@if (e.validacao === 'Pendente') { · aguardando validação do professor }</li> }</ul></div>
      </div>
    }
  `,
  styles: [`.faixa { display: flex; gap: 10px; padding: 10px 14px; margin: 8px 0; border: 1px solid var(--pv-warning-bd); background: var(--pv-warning-bg); border-radius: var(--pv-radius-sm); ul { margin: 4px 0 0; padding-left: 18px; font-size: 13.5px; } }`],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExamesAbertosComponent {
  private readonly req = inject(RequisitosService);
  readonly animalId = input.required<number>();
  protected readonly lista = signal<ExameAberto[]>([]);
  constructor() { toObservable(this.animalId).pipe(switchMap(id => this.req.examesAbertos(id).pipe(catchError(() => of([] as ExameAberto[]))))).subscribe(l => this.lista.set(l)); }
}
