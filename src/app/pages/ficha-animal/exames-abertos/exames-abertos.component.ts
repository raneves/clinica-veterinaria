// RF-55: exames solicitados que ainda não têm resultado, visíveis na ficha e na abertura do atendimento.
import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { catchError, of, switchMap } from 'rxjs';
import { RequisitosService } from '../../../core/api/requisitos.service';
import { ExameAberto } from '../../../core/models/requisitos.models';

@Component({
  selector: 'app-exames-abertos',
  imports: [DatePipe, RouterLink, MatIconModule],
  templateUrl: './exames-abertos.component.html',
  styleUrl: './exames-abertos.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExamesAbertosComponent {
  private readonly req = inject(RequisitosService);
  readonly animalId = input.required<number>();
  /** No diálogo de abertura o número aparece sem link, para não sair do preenchimento. */
  readonly comLink = input(true);
  protected readonly lista = signal<ExameAberto[]>([]);
  constructor() { toObservable(this.animalId).pipe(switchMap(id => this.req.examesAbertos(id).pipe(catchError(() => of([] as ExameAberto[]))))).subscribe(l => this.lista.set(l)); }
}
